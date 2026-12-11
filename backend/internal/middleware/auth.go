package middleware

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type Claims struct {
	UserID int64  `json:"uid"`
	Email  string `json:"email"`
	Role   string `json:"role"`
	jwt.RegisteredClaims
}

func SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("X-XSS-Protection", "0")
		c.Next()
	}
}

// RequireCSRFHeader blocks cross-site state-changing requests (POST/PUT/PATCH/DELETE)
// that do not include the custom X-Requested-With: fetch header. Combined with
// SameSite=Lax HttpOnly cookies, this prevents browser-based CSRF form submissions.
func RequireCSRFHeader() gin.HandlerFunc {
	return func(c *gin.Context) {
		switch c.Request.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			c.Next()
			return
		}
		// Server-to-server webhooks authenticate via dedicated API key rather than browser CSRF headers.
		if strings.HasPrefix(c.Request.URL.Path, "/api/webhooks/") {
			c.Next()
			return
		}
		if c.GetHeader("X-Requested-With") != "fetch" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "missing or invalid CSRF header"})
			return
		}
		c.Next()
	}
}

// VerifyOriginSecret enforces defense-in-depth at the application layer in addition to Nginx.
// Requests without a valid X-Origin-Secret header are rejected when ORIGIN_SECRET is configured.
func VerifyOriginSecret(expectedSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if expectedSecret == "" || c.Request.URL.Path == "/api/health" {
			c.Next()
			return
		}
		provided := c.GetHeader("X-Origin-Secret")
		if len(provided) != len(expectedSecret) || subtle.ConstantTimeCompare([]byte(provided), []byte(expectedSecret)) != 1 {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "forbidden origin"})
			return
		}
		c.Next()
	}
}

const AuthCookieName = "ddc_auth"

func RequireAuth(jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var tokenStr string
		if cookieVal, err := c.Cookie(AuthCookieName); err == nil && cookieVal != "" {
			tokenStr = cookieVal
		} else {
			authHeader := c.GetHeader("Authorization")
			if strings.HasPrefix(authHeader, "Bearer ") {
				tokenStr = strings.TrimPrefix(authHeader, "Bearer ")
			}
		}
		if tokenStr == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "missing or invalid authorization"})
			return
		}

		claims := &Claims{}
		token, err := jwt.ParseWithClaims(tokenStr, claims, func(token *jwt.Token) (any, error) {
			// Explicitly enforce HMAC signing method to prevent algorithm confusion attacks
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, jwt.ErrSignatureInvalid
			}
			return []byte(jwtSecret), nil
		})
		if err != nil || !token.Valid {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid or expired token"})
			return
		}

		c.Set("userID", claims.UserID)
		c.Set("userEmail", claims.Email)
		c.Set("userRole", claims.Role)
		c.Next()
	}
}

func RequireAdmin() gin.HandlerFunc {
	return func(c *gin.Context) {
		role, _ := c.Get("userRole")
		if role != "admin" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin privileges required"})
			return
		}
		c.Next()
	}
}
