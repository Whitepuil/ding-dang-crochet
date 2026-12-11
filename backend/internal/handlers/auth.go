package handlers

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/ding-dang-crochet/backend/internal/audit"
	"github.com/ding-dang-crochet/backend/internal/mailer"
	"github.com/ding-dang-crochet/backend/internal/middleware"
	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const (
	rateLimitWindow        = 15 * time.Minute
	maxAccountAttempts     = 5
	maxIPAttempts          = 20
	otpCooldownDuration    = 3 * time.Minute
	otpValidDuration       = 5 * time.Minute
	otpMaxVerifyAttempts   = 5
	googleVerifyValidTime  = 15 * time.Minute
	authCookieMaxAgeSecond = 86400 // 24 hours
)

var usernameRegex = regexp.MustCompile(`^[a-zA-Z0-9._-]{3,40}$`)

type AuthHandler struct {
	DB             *pgxpool.Pool
	JWTSecret      string
	GoogleClientID string
	FrontendURL    string
	IsProduction   bool
	Mailer         *mailer.Mailer
}

func sha256Hex(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func randomHex(numBytes int) (string, error) {
	b := make([]byte, numBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func randomOTP6() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func maskEmail(email string) string {
	parts := strings.Split(email, "@")
	if len(parts) != 2 {
		return "********@gmail.com"
	}
	local, domain := parts[0], parts[1]
	if len(local) <= 3 {
		return "*****" + "@" + domain
	}
	visible := local[len(local)-min(6, max(2, len(local)/2)):]
	return "*****" + visible + "@" + domain
}

func formatVietnameseDuration(d time.Duration) string {
	if d < time.Second {
		d = time.Second
	}
	totalSec := int(d.Seconds())
	mins := totalSec / 60
	secs := totalSec % 60
	if mins > 0 {
		return fmt.Sprintf("%d phút %d giây", mins, secs)
	}
	return fmt.Sprintf("%d giây", secs)
}

func (h *AuthHandler) clientIP(c *gin.Context) string {
	if xff := strings.TrimSpace(c.GetHeader("X-Forwarded-For")); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	if xri := strings.TrimSpace(c.GetHeader("X-Real-IP")); xri != "" {
		return xri
	}
	return c.ClientIP()
}

// checkRateLimit enforces 5 attempts/account OR 20 attempts/IP within 15 minutes.
func (h *AuthHandler) checkRateLimit(ctx context.Context, action, identifier, ip string) (bool, time.Duration) {
	since := time.Now().Add(-rateLimitWindow)

	var acctCount int
	var acctOldest sql.NullTime
	_ = h.DB.QueryRow(ctx,
		`SELECT COUNT(*), MIN(created_at) FROM auth_attempts
		 WHERE action = $1 AND identifier = $2 AND created_at > $3`,
		action, identifier, since,
	).Scan(&acctCount, &acctOldest)

	if acctCount >= maxAccountAttempts && acctOldest.Valid {
		remaining := time.Until(acctOldest.Time.Add(rateLimitWindow))
		if remaining > 0 {
			return true, remaining
		}
	}

	var ipCount int
	var ipOldest sql.NullTime
	_ = h.DB.QueryRow(ctx,
		`SELECT COUNT(*), MIN(created_at) FROM auth_attempts
		 WHERE action = $1 AND ip_address = $2 AND created_at > $3`,
		action, ip, since,
	).Scan(&ipCount, &ipOldest)

	if ipCount >= maxIPAttempts && ipOldest.Valid {
		remaining := time.Until(ipOldest.Time.Add(rateLimitWindow))
		if remaining > 0 {
			return true, remaining
		}
	}

	return false, 0
}

func (h *AuthHandler) recordAttempt(ctx context.Context, action, identifier, ip string) {
	_, _ = h.DB.Exec(ctx,
		`INSERT INTO auth_attempts (action, identifier, ip_address) VALUES ($1, $2, $3)`,
		action, identifier, ip,
	)
	// Clean up stale rows older than 1 hour opportunistically
	_, _ = h.DB.Exec(ctx, `DELETE FROM auth_attempts WHERE created_at < NOW() - INTERVAL '1 hour'`)
}

func (h *AuthHandler) clearAccountAttempts(ctx context.Context, action string, identifiers ...string) {
	for _, id := range identifiers {
		if id != "" {
			_, _ = h.DB.Exec(ctx,
				`DELETE FROM auth_attempts WHERE action = $1 AND identifier = $2`,
				action, strings.ToLower(strings.TrimSpace(id)),
			)
		}
	}
}

func (h *AuthHandler) setAuthCookie(c *gin.Context, token string) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(
		middleware.AuthCookieName,
		token,
		authCookieMaxAgeSecond,
		"/",
		"",
		h.IsProduction,
		true, // HttpOnly
	)
}

func (h *AuthHandler) clearAuthCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(middleware.AuthCookieName, "", -1, "/", "", h.IsProduction, true)
}

// 1. Standard Register: creates verified customer account and asks user to log in.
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

	// Check duplicate username or email
	var exists int
	if err := h.DB.QueryRow(c.Request.Context(),
		`SELECT COUNT(*) FROM users WHERE LOWER(COALESCE(username, '')) = $1 OR LOWER(email) = $2`,
		username, email,
	).Scan(&exists); err == nil && exists > 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "Username hoặc Email đã được sử dụng"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể mã hóa mật khẩu"})
		return
	}

	var user models.User
	err = h.DB.QueryRow(c.Request.Context(),
		`INSERT INTO users (username, email, full_name, phone, password_hash, role, is_verified)
		 VALUES ($1, $2, $3, $4, $5, 'customer', TRUE)
		 RETURNING id, COALESCE(username, ''), email, full_name, phone, role, created_at`,
		username, email, fullName, phone, string(hash),
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			c.JSON(http.StatusConflict, gin.H{"error": "Username hoặc Email đã được sử dụng"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo tài khoản"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message":  "Đăng ký thành công! Vui lòng đăng nhập để tiếp tục.",
		"username": user.Username,
		"user":     user,
	})
}

// 2. Standard Login with brute-force protection & HttpOnly cookie.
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

	ctx := c.Request.Context()
	ip := h.clientIP(c)

	// Brute-force check BEFORE touching password verification
	if blocked, remaining := h.checkRateLimit(ctx, "login", identifier, ip); blocked {
		audit.Record(h.DB, audit.Entry{
			ActorEmail: identifier,
			Action:     "auth_login_locked",
			TargetType: "user",
			IPAddress:  ip,
			Status:     "blocked",
			Details:    fmt.Sprintf("Chặn brute-force 429 (còn %s)", formatVietnameseDuration(remaining)),
		})
		c.JSON(http.StatusTooManyRequests, gin.H{
			"error": fmt.Sprintf("Bạn đã thực hiện quá nhiều lần. Vui lòng thử lại sau %s.", formatVietnameseDuration(remaining)),
		})
		return
	}

	var (
		user       models.User
		pwHash     sql.NullString
		googleID   sql.NullString
		isVerified bool
	)
	err := h.DB.QueryRow(ctx,
		`SELECT id, COALESCE(username, ''), email, full_name, phone, password_hash, google_id, is_verified, role, created_at
		 FROM users WHERE LOWER(email) = $1 OR LOWER(COALESCE(username, '')) = $1`,
		identifier,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &pwHash, &googleID, &isVerified, &user.Role, &user.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			h.recordAttempt(ctx, "login", identifier, ip)
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Tên đăng nhập/email hoặc mật khẩu không đúng."})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi xác thực hệ thống"})
		return
	}

	// Google-only account without password
	if (!pwHash.Valid || pwHash.String == "") && googleID.Valid && googleID.String != "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Tài khoản này sử dụng đăng nhập Google. Vui lòng bấm Đăng nhập bằng Google.",
		})
		return
	}

	if !isVerified {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Tài khoản chưa xác nhận email. Vui lòng kiểm tra Gmail hoặc bấm Đăng nhập bằng Google để gửi lại liên kết xác nhận.",
		})
		return
	}

	if !pwHash.Valid || bcrypt.CompareHashAndPassword([]byte(pwHash.String), []byte(req.Password)) != nil {
		h.recordAttempt(ctx, "login", identifier, ip)
		uid := user.ID
		audit.Record(h.DB, audit.Entry{
			ActorID:    &uid,
			ActorEmail: user.Email,
			ActorRole:  user.Role,
			Action:     "auth_login_failed",
			TargetType: "user",
			TargetID:   fmt.Sprintf("%d", user.ID),
			IPAddress:  ip,
			Status:     "warning",
			Details:    "Nhập sai mật khẩu",
		})
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Tên đăng nhập/email hoặc mật khẩu không đúng."})
		return
	}

	// Success: clear failed attempts and issue HttpOnly cookie
	h.clearAccountAttempts(ctx, "login", identifier, user.Username, user.Email)

	token, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo phiên đăng nhập"})
		return
	}

	h.setAuthCookie(c, token)
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

func (h *AuthHandler) Logout(c *gin.Context) {
	h.clearAuthCookie(c)
	c.JSON(http.StatusOK, gin.H{"message": "Đã đăng xuất"})
}

type googleTokenInfo struct {
	Sub           string `json:"sub"`
	Aud           string `json:"aud"`
	Iss           string `json:"iss"`
	Email         string `json:"email"`
	EmailVerified string `json:"email_verified"`
	Name          string `json:"name"`
}

// 3. Google OAuth (3-case logic: New -> Verify email 15m, Unverified -> Resend link 15m, Verified -> Direct login)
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

	if info.Aud != h.GoogleClientID {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Google token không thuộc ứng dụng này"})
		return
	}
	if info.Iss != "https://accounts.google.com" && info.Iss != "accounts.google.com" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Nguồn phát hành Google token không hợp lệ"})
		return
	}
	if info.EmailVerified != "true" || strings.TrimSpace(info.Email) == "" || strings.TrimSpace(info.Sub) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Tài khoản Google chưa xác minh email"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(info.Email))
	fullName := strings.TrimSpace(info.Name)
	if fullName == "" {
		fullName = strings.Split(email, "@")[0]
	}

	ctx := c.Request.Context()
	var (
		user       models.User
		googleID   sql.NullString
		isVerified bool
	)
	err = h.DB.QueryRow(ctx,
		`SELECT id, COALESCE(username, ''), email, full_name, phone, google_id, is_verified, role, created_at
		 FROM users WHERE LOWER(email) = $1`,
		email,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &googleID, &isVerified, &user.Role, &user.CreatedAt)

	// Case A: Brand new user -> create with password_hash=NULL, is_verified=FALSE, send 15-min email link
	if errors.Is(err, pgx.ErrNoRows) {
		base := regexp.MustCompile(`[^a-z0-9._-]`).ReplaceAllString(strings.Split(email, "@")[0], "")
		if len(base) < 3 {
			base = "user"
		}
		if len(base) > 28 {
			base = base[:28]
		}
		suffix, _ := randomHex(3)
		username := fmt.Sprintf("%s_%s", base, suffix)

		rawToken, tokErr := randomHex(32)
		if tokErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo liên kết xác nhận"})
			return
		}
		tokenHash := sha256Hex(rawToken)
		expiresAt := time.Now().Add(googleVerifyValidTime)

		_, insErr := h.DB.Exec(ctx,
			`INSERT INTO users (username, email, full_name, phone, password_hash, google_id, is_verified, verify_token_hash, verify_expires_at, role)
			 VALUES ($1, $2, $3, '', NULL, $4, FALSE, $5, $6, 'customer')`,
			username, email, fullName, info.Sub, tokenHash, expiresAt,
		)
		if insErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể khởi tạo tài khoản Google"})
			return
		}

		verifyLink := fmt.Sprintf("%s/verify-google?token=%s", strings.TrimRight(h.FrontendURL, "/"), rawToken)
		if mailErr := h.Mailer.SendGoogleVerification(email, fullName, verifyLink); mailErr != nil {
			log.Printf("Failed to send Google verification email to %s: %v", email, mailErr)
		}

		c.JSON(http.StatusAccepted, gin.H{
			"status":  "verification_required",
			"email":   email,
			"message": fmt.Sprintf("Chúng tôi đã gửi liên kết xác nhận (hiệu lực 15 phút) đến Gmail %s. Vui lòng mở hộp thư và bấm \"Xác nhận & Vào Shop\" để kích hoạt tài khoản.", email),
		})
		return
	} else if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi truy vấn tài khoản"})
		return
	}

	// Case B: Existing user from previous Google attempt, still unverified -> refresh 15-min token & resend email
	if !isVerified {
		rawToken, tokErr := randomHex(32)
		if tokErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo liên kết xác nhận"})
			return
		}
		tokenHash := sha256Hex(rawToken)
		expiresAt := time.Now().Add(googleVerifyValidTime)

		_, _ = h.DB.Exec(ctx,
			`UPDATE users SET google_id = COALESCE(google_id, $1), verify_token_hash = $2, verify_expires_at = $3 WHERE id = $4`,
			info.Sub, tokenHash, expiresAt, user.ID,
		)

		verifyLink := fmt.Sprintf("%s/verify-google?token=%s", strings.TrimRight(h.FrontendURL, "/"), rawToken)
		if mailErr := h.Mailer.SendGoogleVerification(email, user.FullName, verifyLink); mailErr != nil {
			log.Printf("Failed to resend Google verification email to %s: %v", email, mailErr)
		}

		c.JSON(http.StatusAccepted, gin.H{
			"status":  "verification_required",
			"email":   email,
			"message": fmt.Sprintf("Tài khoản chưa được kích hoạt. Chúng tôi vừa gửi lại liên kết xác nhận mới (hiệu lực 15 phút) tới Gmail %s.", email),
		})
		return
	}

	// Case C: Already verified (either previous Google login or standard registration with same Gmail)
	if !googleID.Valid || googleID.String == "" {
		_, _ = h.DB.Exec(ctx, `UPDATE users SET google_id = $1 WHERE id = $2`, info.Sub, user.ID)
	}

	token, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo phiên đăng nhập"})
		return
	}

	h.setAuthCookie(c, token)
	c.JSON(http.StatusOK, gin.H{"status": "authenticated", "token": token, "user": user})
}

// VerifyGoogle activates a pending Google account from email link and logs the user in immediately.
func (h *AuthHandler) VerifyGoogle(c *gin.Context) {
	rawToken := strings.TrimSpace(c.Query("token"))
	if rawToken == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Liên kết xác nhận không hợp lệ"})
		return
	}

	tokenHash := sha256Hex(rawToken)
	ctx := c.Request.Context()

	var (
		user      models.User
		expiresAt sql.NullTime
	)
	err := h.DB.QueryRow(ctx,
		`SELECT id, COALESCE(username, ''), email, full_name, phone, role, created_at, verify_expires_at
		 FROM users WHERE verify_token_hash = $1`,
		tokenHash,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone, &user.Role, &user.CreatedAt, &expiresAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Liên kết xác nhận không tồn tại hoặc đã được sử dụng"})
		return
	}

	if !expiresAt.Valid || time.Now().After(expiresAt.Time) {
		c.JSON(http.StatusGone, gin.H{"error": "Liên kết xác nhận đã hết hạn (15 phút). Vui lòng bấm Đăng nhập bằng Google để nhận liên kết mới."})
		return
	}

	_, err = h.DB.Exec(ctx,
		`UPDATE users SET is_verified = TRUE, verify_token_hash = NULL, verify_expires_at = NULL WHERE id = $1`,
		user.ID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể kích hoạt tài khoản"})
		return
	}

	jwtToken, err := h.issueToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo phiên đăng nhập"})
		return
	}

	h.setAuthCookie(c, jwtToken)
	c.JSON(http.StatusOK, gin.H{
		"message": "Xác nhận tài khoản thành công! Chào mừng bạn đến với Ding Dang Crochet.",
		"token":   jwtToken,
		"user":    user,
	})
}

// 4. Forgot Password — Step 1: Request 6-digit OTP (rate limited, fake masked email for non-existent/admin)
func (h *AuthHandler) ForgotRequest(c *gin.Context) {
	var req models.ForgotPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập tên đăng nhập hoặc email hợp lệ"})
		return
	}

	identifier := strings.ToLower(strings.TrimSpace(req.Identifier))
	ctx := c.Request.Context()
	ip := h.clientIP(c)

	if blocked, remaining := h.checkRateLimit(ctx, "otp", identifier, ip); blocked {
		c.JSON(http.StatusTooManyRequests, gin.H{
			"error": fmt.Sprintf("Bạn đã yêu cầu gửi mã quá nhiều lần. Vui lòng thử lại sau %s.", formatVietnameseDuration(remaining)),
		})
		return
	}

	var (
		userID      int64
		email       string
		fullName    string
		role        string
		otpLastSent sql.NullTime
	)
	err := h.DB.QueryRow(ctx,
		`SELECT id, email, full_name, role, otp_last_sent_at
		 FROM users WHERE LOWER(email) = $1 OR LOWER(COALESCE(username, '')) = $1`,
		identifier,
	).Scan(&userID, &email, &fullName, &role, &otpLastSent)

	// Anti-enumeration: if not found OR admin -> do NOT send email, pretend success with fake masked email
	if err != nil || role == "admin" {
		h.recordAttempt(ctx, "otp", identifier, ip)
		c.JSON(http.StatusOK, gin.H{
			"masked_email":     "********@gmail.com",
			"cooldown_seconds": int(otpCooldownDuration.Seconds()),
			"message":          "Mã OTP 6 số đã được gửi tới Gmail của tài khoản (hiệu lực 5 phút).",
		})
		return
	}

	// Enforce 3-minute resend cooldown
	if otpLastSent.Valid {
		elapsed := time.Since(otpLastSent.Time)
		if elapsed < otpCooldownDuration {
			wait := otpCooldownDuration - elapsed
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error":               fmt.Sprintf("Vui lòng đợi thêm %s trước khi gửi lại mã OTP.", formatVietnameseDuration(wait)),
				"retry_after_seconds": int(wait.Seconds()) + 1,
			})
			return
		}
	}

	otp, otpErr := randomOTP6()
	if otpErr != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể tạo mã OTP"})
		return
	}

	now := time.Now()
	_, err = h.DB.Exec(ctx,
		`UPDATE users
		 SET otp_hash = $1, otp_expires_at = $2, otp_attempts = 0, otp_last_sent_at = $3
		 WHERE id = $4`,
		sha256Hex(otp), now.Add(otpValidDuration), now, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể lưu mã OTP"})
		return
	}

	h.recordAttempt(ctx, "otp", identifier, ip)

	if mailErr := h.Mailer.SendPasswordResetOTP(email, fullName, otp); mailErr != nil {
		log.Printf("Failed to send OTP email to %s: %v", email, mailErr)
	}

	c.JSON(http.StatusOK, gin.H{
		"masked_email":     maskEmail(email),
		"cooldown_seconds": int(otpCooldownDuration.Seconds()),
		"message":          "Mã OTP 6 số đã được gửi tới Gmail của bạn (hiệu lực 5 phút).",
	})
}

// 4. Forgot Password — Step 2: Verify 6-digit OTP (max 5 wrong attempts, 5-min TTL)
func (h *AuthHandler) ForgotVerify(c *gin.Context) {
	var req models.ForgotVerifyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã OTP phải gồm đúng 6 chữ số"})
		return
	}

	identifier := strings.ToLower(strings.TrimSpace(req.Identifier))
	ctx := c.Request.Context()

	var (
		userID      int64
		role        string
		otpHash     sql.NullString
		otpExpires  sql.NullTime
		otpAttempts int
	)
	err := h.DB.QueryRow(ctx,
		`SELECT id, role, otp_hash, otp_expires_at, otp_attempts
		 FROM users WHERE LOWER(email) = $1 OR LOWER(COALESCE(username, '')) = $1`,
		identifier,
	).Scan(&userID, &role, &otpHash, &otpExpires, &otpAttempts)

	if err != nil || role == "admin" || !otpHash.Valid || otpHash.String == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã OTP không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu gửi lại mã mới."})
		return
	}

	if !otpExpires.Valid || time.Now().After(otpExpires.Time) {
		_, _ = h.DB.Exec(ctx, `UPDATE users SET otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0 WHERE id = $1`, userID)
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã OTP đã hết hạn (5 phút). Vui lòng bấm gửi lại mã mới."})
		return
	}

	providedHash := sha256Hex(strings.TrimSpace(req.OTP))
	if subtle.ConstantTimeCompare([]byte(providedHash), []byte(otpHash.String)) != 1 {
		nextAttempts := otpAttempts + 1
		if nextAttempts >= otpMaxVerifyAttempts {
			_, _ = h.DB.Exec(ctx, `UPDATE users SET otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0 WHERE id = $1`, userID)
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhập sai quá 5 lần. Mã OTP đã bị hủy, vui lòng gửi mã mới."})
			return
		}
		_, _ = h.DB.Exec(ctx, `UPDATE users SET otp_attempts = $1 WHERE id = $2`, nextAttempts, userID)
		left := otpMaxVerifyAttempts - nextAttempts
		c.JSON(http.StatusBadRequest, gin.H{
			"error":          fmt.Sprintf("Mã OTP không đúng. Bạn còn %d lần thử.", left),
			"attempts_left":  left,
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{"verified": true, "message": "Xác thực OTP thành công. Vui lòng đặt mật khẩu mới."})
}

// 4. Forgot Password — Step 3: Reset Password (re-verifies OTP server-side to prevent step-skipping)
func (h *AuthHandler) ForgotReset(c *gin.Context) {
	var req models.ForgotResetRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mật khẩu mới cần tối thiểu 8 ký tự và mã OTP hợp lệ"})
		return
	}

	identifier := strings.ToLower(strings.TrimSpace(req.Identifier))
	ctx := c.Request.Context()

	var (
		userID     int64
		username   string
		email      string
		role       string
		otpHash    sql.NullString
		otpExpires sql.NullTime
	)
	err := h.DB.QueryRow(ctx,
		`SELECT id, COALESCE(username, ''), email, role, otp_hash, otp_expires_at
		 FROM users WHERE LOWER(email) = $1 OR LOWER(COALESCE(username, '')) = $1`,
		identifier,
	).Scan(&userID, &username, &email, &role, &otpHash, &otpExpires)

	if err != nil || role == "admin" || !otpHash.Valid || otpHash.String == "" || !otpExpires.Valid || time.Now().After(otpExpires.Time) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Phiên đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng thực hiện lại từ đầu."})
		return
	}

	providedHash := sha256Hex(strings.TrimSpace(req.OTP))
	if subtle.ConstantTimeCompare([]byte(providedHash), []byte(otpHash.String)) != 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã OTP xác thực không khớp. Không thể đặt lại mật khẩu."})
		return
	}

	newHash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), 12)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể mã hóa mật khẩu mới"})
		return
	}

	_, err = h.DB.Exec(ctx,
		`UPDATE users
		 SET password_hash = $1, is_verified = TRUE, otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0
		 WHERE id = $2`,
		string(newHash), userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể cập nhật mật khẩu mới"})
		return
	}

	h.clearAccountAttempts(ctx, "login", identifier, username, email)
	uid := userID
	audit.Record(h.DB, audit.Entry{
		ActorID:    &uid,
		ActorEmail: email,
		ActorRole:  role,
		Action:     "auth_password_reset",
		TargetType: "user",
		TargetID:   fmt.Sprintf("%d", userID),
		IPAddress:  h.clientIP(c),
		Status:     "success",
		Details:    "Đặt lại mật khẩu thành công qua OTP 3 bước",
	})
	c.JSON(http.StatusOK, gin.H{"message": "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ."})
}

func (h *AuthHandler) Me(c *gin.Context) {
	userID := c.GetInt64("userID")
	var (
		user     models.User
		pwHash   sql.NullString
		googleID sql.NullString
	)
	err := h.DB.QueryRow(c.Request.Context(),
		`SELECT id, COALESCE(username, ''), email, full_name, phone,
		        COALESCE(default_address, ''), COALESCE(default_province, ''), COALESCE(default_ward, ''),
		        password_hash, google_id, role, created_at
		 FROM users WHERE id = $1`,
		userID,
	).Scan(
		&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone,
		&user.DefaultAddress, &user.DefaultProvince, &user.DefaultWard,
		&pwHash, &googleID, &user.Role, &user.CreatedAt,
	)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	user.HasPassword = pwHash.Valid && pwHash.String != ""
	if googleID.Valid && googleID.String != "" && !user.HasPassword {
		user.AuthProvider = "google"
	} else {
		user.AuthProvider = "local"
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (h *AuthHandler) UpdateProfile(c *gin.Context) {
	var req models.UpdateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thông tin hồ sơ không hợp lệ (họ tên tối thiểu 2 ký tự)"})
		return
	}

	userID := c.GetInt64("userID")
	var (
		user     models.User
		pwHash   sql.NullString
		googleID sql.NullString
	)
	err := h.DB.QueryRow(c.Request.Context(),
		`UPDATE users
		 SET full_name = $1, phone = $2, default_address = $3, default_province = $4, default_ward = $5
		 WHERE id = $6
		 RETURNING id, COALESCE(username, ''), email, full_name, phone,
		           COALESCE(default_address, ''), COALESCE(default_province, ''), COALESCE(default_ward, ''),
		           password_hash, google_id, role, created_at`,
		strings.TrimSpace(req.FullName),
		strings.TrimSpace(req.Phone),
		strings.TrimSpace(req.DefaultAddress),
		strings.TrimSpace(req.DefaultProvince),
		strings.TrimSpace(req.DefaultWard),
		userID,
	).Scan(
		&user.ID, &user.Username, &user.Email, &user.FullName, &user.Phone,
		&user.DefaultAddress, &user.DefaultProvince, &user.DefaultWard,
		&pwHash, &googleID, &user.Role, &user.CreatedAt,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể cập nhật thông tin cá nhân"})
		return
	}
	user.HasPassword = pwHash.Valid && pwHash.String != ""
	if googleID.Valid && googleID.String != "" && !user.HasPassword {
		user.AuthProvider = "google"
	} else {
		user.AuthProvider = "local"
	}
	uid := user.ID
	audit.Record(h.DB, audit.Entry{
		ActorID:    &uid,
		ActorEmail: user.Email,
		ActorRole:  user.Role,
		Action:     "profile_updated",
		TargetType: "user",
		TargetID:   fmt.Sprintf("%d", user.ID),
		IPAddress:  h.clientIP(c),
		Status:     "success",
		Details:    "Cập nhật thông tin hồ sơ & địa chỉ mặc định",
	})
	c.JSON(http.StatusOK, gin.H{"message": "Đã lưu thông tin cá nhân", "user": user})
}

func (h *AuthHandler) ChangePassword(c *gin.Context) {
	var req models.ChangePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mật khẩu mới phải có từ 8 đến 72 ký tự"})
		return
	}

	userID := c.GetInt64("userID")
	ctx := c.Request.Context()

	var (
		email  string
		role   string
		pwHash sql.NullString
	)
	if err := h.DB.QueryRow(ctx,
		`SELECT email, role, password_hash FROM users WHERE id = $1`,
		userID,
	).Scan(&email, &role, &pwHash); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy tài khoản"})
		return
	}

	// Google-only accounts manage authentication via Google and cannot change password here
	if !pwHash.Valid || pwHash.String == "" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Tài khoản đăng nhập bằng Google không hỗ trợ đổi mật khẩu tại đây"})
		return
	}
	if req.CurrentPassword == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập mật khẩu hiện tại"})
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(pwHash.String), []byte(req.CurrentPassword)) != nil {
		uid := userID
		audit.Record(h.DB, audit.Entry{
			ActorID:    &uid,
			ActorEmail: email,
			ActorRole:  role,
			Action:     "auth_password_change_failed",
			TargetType: "user",
			TargetID:   fmt.Sprintf("%d", userID),
			IPAddress:  h.clientIP(c),
			Status:     "warning",
			Details:    "Nhập sai mật khẩu hiện tại khi đổi mật khẩu",
		})
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Mật khẩu hiện tại không đúng"})
		return
	}

	newHash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), 12)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể mã hóa mật khẩu mới"})
		return
	}

	if _, err := h.DB.Exec(ctx, `UPDATE users SET password_hash = $1 WHERE id = $2`, string(newHash), userID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể cập nhật mật khẩu"})
		return
	}

	uid := userID
	audit.Record(h.DB, audit.Entry{
		ActorID:    &uid,
		ActorEmail: email,
		ActorRole:  role,
		Action:     "auth_password_changed",
		TargetType: "user",
		TargetID:   fmt.Sprintf("%d", userID),
		IPAddress:  h.clientIP(c),
		Status:     "success",
		Details:    "Đổi mật khẩu tài khoản thành công",
	})

	c.JSON(http.StatusOK, gin.H{"message": "Đổi mật khẩu thành công!"})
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
