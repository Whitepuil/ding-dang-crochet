package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/ding-dang-crochet/backend/internal/config"
	"github.com/ding-dang-crochet/backend/internal/database"
	"github.com/ding-dang-crochet/backend/internal/handlers"
	"github.com/ding-dang-crochet/backend/internal/mailer"
	"github.com/ding-dang-crochet/backend/internal/middleware"
	"github.com/gin-gonic/gin"
)

func main() {
	cfg := config.Load()

	if cfg.AppEnv == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	ctx := context.Background()
	dbPool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("database init error: %v", err)
	}
	defer dbPool.Close()

	if err := database.MigrateAndSeed(ctx, dbPool, cfg.AdminEmail, cfg.AdminPassword); err != nil {
		log.Fatalf("migration error: %v", err)
	}

	router := gin.New()
	router.Use(gin.Logger(), gin.Recovery())
	router.Use(middleware.SecurityHeaders())
	router.Use(middleware.VerifyOriginSecret(cfg.OriginSecret))
	router.Use(middleware.RequireCSRFHeader())
	_ = router.SetTrustedProxies(nil)

	mailSender := &mailer.Mailer{
		Host: cfg.SMTPHost,
		Port: cfg.SMTPPort,
		User: cfg.SMTPUser,
		Pass: cfg.SMTPPass,
		From: cfg.SMTPFrom,
	}

	authHandler := &handlers.AuthHandler{
		DB:             dbPool,
		JWTSecret:      cfg.JWTSecret,
		GoogleClientID: cfg.GoogleClientID,
		FrontendURL:    cfg.FrontendURL,
		IsProduction:   cfg.AppEnv == "production",
		Mailer:         mailSender,
	}
	adminNotifyEmail := cfg.AdminEmail
	if adminNotifyEmail == "" || strings.HasSuffix(adminNotifyEmail, ".local") {
		adminNotifyEmail = cfg.SMTPUser
	}

	productHandler := &handlers.ProductHandler{DB: dbPool}
	orderHandler := &handlers.OrderHandler{
		DB:                 dbPool,
		Mailer:             mailSender,
		AdminNotifyEmail:   adminNotifyEmail,
		VietQRBankID:       cfg.VietQRBankID,
		VietQRAccountNo:    cfg.VietQRAccountNo,
		VietQRAccountName:  cfg.VietQRAccountName,
		SePayWebhookAPIKey: cfg.SePayWebhookAPIKey,
	}
	blogHandler := &handlers.BlogHandler{DB: dbPool}
	uploadHandler := &handlers.UploadHandler{UploadDir: "/data/uploads"}
	auditHandler := &handlers.AuditHandler{DB: dbPool}

	api := router.Group("/api")
	{
		api.GET("/health", func(c *gin.Context) {
			pingCtx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
			defer cancel()
			if err := dbPool.Ping(pingCtx); err != nil {
				c.JSON(http.StatusServiceUnavailable, gin.H{"status": "degraded", "database": "unreachable"})
				return
			}
			c.JSON(http.StatusOK, gin.H{
				"status":      "ok",
				"service":     "ding-dang-crochet-api",
				"environment": cfg.AppEnv,
			})
		})

		// Auth routes
		api.POST("/auth/register", authHandler.Register)
		api.POST("/auth/login", authHandler.Login)
		api.POST("/auth/logout", authHandler.Logout)
		api.POST("/auth/google", authHandler.GoogleAuth)
		api.GET("/auth/verify-google", authHandler.VerifyGoogle)
		api.POST("/auth/forgot/request", authHandler.ForgotRequest)
		api.POST("/auth/forgot/verify", authHandler.ForgotVerify)
		api.POST("/auth/forgot/reset", authHandler.ForgotReset)
		api.GET("/auth/me", middleware.RequireAuth(cfg.JWTSecret), authHandler.Me)
		api.PUT("/auth/profile", middleware.RequireAuth(cfg.JWTSecret), authHandler.UpdateProfile)
		api.PUT("/auth/password", middleware.RequireAuth(cfg.JWTSecret), authHandler.ChangePassword)

		// SePay real-time payment webhook (authenticated via SEPAY_WEBHOOK_API_KEY)
		api.POST("/webhooks/sepay", orderHandler.SePayWebhook)

		// Public product, blog & uploaded image serving
		api.GET("/products", productHandler.List)
		api.GET("/products/:id", productHandler.GetByID)
		api.GET("/posts", blogHandler.List)
		api.GET("/posts/:id", blogHandler.GetByID)
		api.GET("/uploads/:filename", uploadHandler.ServeImage)

		// Authenticated customer/admin order routes
		authRoutes := api.Group("/")
		authRoutes.Use(middleware.RequireAuth(cfg.JWTSecret))
		{
			authRoutes.POST("/orders", orderHandler.Create)
			authRoutes.GET("/orders", orderHandler.List)
			authRoutes.GET("/orders/:id/payment-status", orderHandler.PaymentStatus)
			authRoutes.POST("/orders/:id/cancel", orderHandler.CancelByUser)
		}

		// Admin-only product, order, user, blog & security audit management
		adminRoutes := api.Group("/admin")
		adminRoutes.Use(middleware.RequireAuth(cfg.JWTSecret), middleware.RequireAdmin())
		{
			adminRoutes.POST("/products", productHandler.Create)
			adminRoutes.PUT("/products/:id", productHandler.Update)
			adminRoutes.DELETE("/products/:id", productHandler.Delete)
			adminRoutes.PATCH("/orders/:id/status", orderHandler.UpdateStatus)
			adminRoutes.GET("/users", authHandler.ListUsers)
			adminRoutes.GET("/audit-logs", auditHandler.List)
			adminRoutes.POST("/posts", blogHandler.Create)
			adminRoutes.DELETE("/posts/:id", blogHandler.Delete)
			adminRoutes.POST("/upload", uploadHandler.UploadImage)
		}
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("Ding Dang Crochet Go API listening on :%s (%s)", cfg.Port, cfg.AppEnv)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("Shutting down server gracefully...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("forced shutdown: %v", err)
	}
}
