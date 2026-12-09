package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/ding-dang-crochet/backend/internal/middleware"
	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

var usernameRegex = regexp.MustCompile(`^[a-zA-Z0-9._-]{3,40}$`)

type AuthHandler struct {
	DB             *pgxpool.Pool
	JWTSecret      string
	GoogleClientID string
}

func (h *AuthHandler) Register(c *gin.Context) {
	var req models.RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng kiểm tra lại thông tin đăng ký (mật khẩu tối thiểu 8 ký tự)"})
		return
	}

	username := strings.ToLower(strings.TrimSpace(req.Username))
	if !usernameRegex.MatchString(username) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tên tài khoản chỉ gồm chữ, số, dấu chấm, gạch dưới (3–40 ký tự)"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	fullName := strings.TrimSpace(req.FullName)
	phone := strings.TrimSpace(req.Phone)

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to secure password"})
		return
	}

	var user models.User
	err = h.DB.QueryRow(c.Request.Context(),
		`INSERT INTO users (username, email, full_name, phone, password_hash, role)
		 VALUES ($1, $2, $3, $4, $5, 'customer')
		 RETURNING id, COALESCE(username, ''), email, full_name, phone, role, created_at`,
		username, email, fullName, phone, string(hash),
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if strings.Contains(pgErr.ConstraintName, "username") {
				c.JSON(http.StatusConflict, gin.H{"error": "Tên tài khoản đã được sử dụng"})
				return
			}
			c.JSON(http.StatusConflict, gin.H{"error": "Email này đã được đăng ký"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create user"})
		return
	}

	token, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"token": token, "user": user})
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req models.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập đầy đủ tài khoản và mật khẩu"})
		return
	}

	identifier := strings.ToLower(strings.TrimSpace(req.Identifier))
	if identifier == "" {
		identifier = strings.ToLower(strings.TrimSpace(req.Email))
	}
	if identifier == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập tên tài khoản hoặc email"})
		return
	}

	var user models.User
	err := h.DB.QueryRow(c.Request.Context(),
		`SELECT id, COALESCE(username, ''), email, full_name, phone, password_hash, role, created_at
		 FROM users WHERE LOWER(email) = $1 OR LOWER(COALESCE(username, '')) = $1`,
		identifier,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.PasswordHash, &user.Role, &user.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Tài khoản/email hoặc mật khẩu không chính xác"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "authentication failed"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Tài khoản/email hoặc mật khẩu không chính xác"})
		return
	}

	token, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

// ForgotPassword returns a generic response to prevent user enumeration (OWASP best practice).
func (h *AuthHandler) ForgotPassword(c *gin.Context) {
	var req models.ForgotPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập email hoặc tên tài khoản hợp lệ"})
		return
	}
	log.Printf("Password reset requested for identifier: %s", strings.TrimSpace(req.Identifier))
	c.JSON(http.StatusOK, gin.H{
		"message": "Nếu tài khoản hoặc email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu sẽ được gửi tới hộp thư của bạn.",
	})
}

type googleTokenInfo struct {
	Aud           string `json:"aud"`
	Iss           string `json:"iss"`
	Email         string `json:"email"`
	EmailVerified string `json:"email_verified"`
	Name          string `json:"name"`
}

// GoogleAuth verifies a Google Identity Services ID token and logs in or auto-registers the user.
func (h *AuthHandler) GoogleAuth(c *gin.Context) {
	if strings.TrimSpace(h.GoogleClientID) == "" {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"error": "Đăng nhập Google chưa được cấu hình GOOGLE_CLIENT_ID trên máy chủ",
		})
		return
	}

	var req models.GoogleAuthRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thiếu Google ID token"})
		return
	}

	verifyURL := "https://oauth2.googleapis.com/tokeninfo?id_token=" + url.QueryEscape(req.IDToken)
	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Get(verifyURL)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Không thể kết nối Google để xác thực tài khoản"})
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Google token không hợp lệ hoặc đã hết hạn"})
		return
	}

	var info googleTokenInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Dữ liệu xác thực Google không hợp lệ"})
		return
	}

	// Enforce strict audience, issuer, and verified email checks
	if info.Aud != h.GoogleClientID {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Google token không thuộc ứng dụng này"})
		return
	}
	if info.Iss != "https://accounts.google.com" && info.Iss != "accounts.google.com" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Nguồn phát hành Google token không hợp lệ"})
		return
	}
	if info.EmailVerified != "true" || strings.TrimSpace(info.Email) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Tài khoản Google chưa xác minh email"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(info.Email))
	fullName := strings.TrimSpace(info.Name)
	if fullName == "" {
		fullName = strings.Split(email, "@")[0]
	}

	ctx := c.Request.Context()
	var user models.User
	err = h.DB.QueryRow(ctx,
		`SELECT id, COALESCE(username, ''), email, full_name, phone, role, created_at
		 FROM users WHERE LOWER(email) = $1`,
		email,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt)

	if errors.Is(err, pgx.ErrNoRows) {
		// Auto-register new customer account from verified Google identity
		base := regexp.MustCompile(`[^a-z0-9._-]`).ReplaceAllString(strings.Split(email, "@")[0], "")
		if len(base) < 3 {
			base = "user"
		}
		if len(base) > 28 {
			base = base[:28]
		}
		randBuf := make([]byte, 3)
		_, _ = rand.Read(randBuf)
		username := fmt.Sprintf("%s_%s", base, hex.EncodeToString(randBuf))

		// Generate random unguessable password hash so password login cannot be abused
		pwBuf := make([]byte, 24)
		_, _ = rand.Read(pwBuf)
		hash, hashErr := bcrypt.GenerateFromPassword([]byte(hex.EncodeToString(pwBuf)), 12)
		if hashErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to initialize account"})
			return
		}

		err = h.DB.QueryRow(ctx,
			`INSERT INTO users (username, email, full_name, phone, password_hash, role)
			 VALUES ($1, $2, $3, '', $4, 'customer')
			 RETURNING id, COALESCE(username, ''), email, full_name, phone, role, created_at`,
			username, email, fullName, string(hash),
		).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo tài khoản từ Google"})
			return
		}
	} else if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi truy vấn tài khoản"})
		return
	}

	token, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

func (h *AuthHandler) Me(c *gin.Context) {
	userID := c.GetInt64("userID")
	var user models.User
	err := h.DB.QueryRow(c.Request.Context(),
		`SELECT id, COALESCE(username, ''), email, full_name, phone, role, created_at FROM users WHERE id = $1`,
		userID,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (h *AuthHandler) ListUsers(c *gin.Context) {
	rows, err := h.DB.Query(c.Request.Context(),
		`SELECT id, COALESCE(username, ''), email, full_name, phone, role, created_at FROM users ORDER BY id DESC`,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load users"})
		return
	}
	defer rows.Close()

	users := make([]models.User, 0)
	for rows.Next() {
		var u models.User
		if err := rows.Scan(&u.ID, &u.Username, &u.Email, &u.FullName, &u.Phone, &u.Role, &u.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan user"})
			return
		}
		users = append(users, u)
	}

	c.JSON(http.StatusOK, gin.H{"users": users})
}

func (h *AuthHandler) issueToken(user models.User) (string, error) {
	now := time.Now()
	claims := middleware.Claims{
		UserID: user.ID,
		Email:  user.Email,
		Role:   user.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "ding-dang-crochet-api",
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(24 * time.Hour)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(h.JWTSecret))
}
