package config

import (
	"log"
	"os"
)

type Config struct {
	Port           string
	AppEnv         string
	DatabaseURL    string
	JWTSecret      string
	OriginSecret   string
	GoogleClientID string
	FrontendURL    string
	SMTPHost       string
	SMTPPort       string
	SMTPUser       string
	SMTPPass       string
	SMTPFrom           string
	AdminEmail         string
	AdminPassword      string
	VietQRBankID       string
	VietQRAccountNo    string
	VietQRAccountName  string
	SePayWebhookAPIKey string
}

func Load() *Config {
	smtpUser := os.Getenv("SMTP_USER")
	cfg := &Config{
		Port:               getEnv("PORT", "8080"),
		AppEnv:             getEnv("APP_ENV", "development"),
		DatabaseURL:        os.Getenv("DATABASE_URL"),
		JWTSecret:          os.Getenv("JWT_SECRET"),
		OriginSecret:       os.Getenv("ORIGIN_SECRET"),
		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		FrontendURL:        getEnv("FRONTEND_URL", "http://localhost:8080"),
		SMTPHost:           getEnv("SMTP_HOST", "smtp.gmail.com"),
		SMTPPort:           getEnv("SMTP_PORT", "587"),
		SMTPUser:           smtpUser,
		SMTPPass:           os.Getenv("SMTP_PASS"),
		SMTPFrom:           getEnv("SMTP_FROM", smtpUser),
		AdminEmail:         getEnv("ADMIN_EMAIL", "admin@dingdangcrochet.local"),
		AdminPassword:      getEnv("ADMIN_PASSWORD", "admin123"),
		VietQRBankID:       os.Getenv("VIETQR_BANK_ID"),
		VietQRAccountNo:    os.Getenv("VIETQR_ACCOUNT_NO"),
		VietQRAccountName:  os.Getenv("VIETQR_ACCOUNT_NAME"),
		SePayWebhookAPIKey: os.Getenv("SEPAY_WEBHOOK_API_KEY"),
	}

	if cfg.DatabaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	if cfg.JWTSecret == "" {
		log.Fatal("JWT_SECRET is required")
	}
	if cfg.AppEnv == "production" && len(cfg.JWTSecret) < 32 {
		log.Fatal("JWT_SECRET must be at least 32 characters in production")
	}

	return cfg
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
