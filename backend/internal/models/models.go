package models

import "time"

type User struct {
	ID           int64     `json:"id"`
	Username     string    `json:"username"`
	Email        string    `json:"email"`
	FullName     string    `json:"full_name"`
	Phone        string    `json:"phone"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"created_at"`
}

type Product struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Category    string    `json:"category"`
	Description string    `json:"description"`
	PriceVND    int64     `json:"price_vnd"`
	Stock       int       `json:"stock"`
	ImageURL    string    `json:"image_url"`
	Images      []string  `json:"images"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type Order struct {
	ID              int64       `json:"id"`
	UserID          int64       `json:"user_id"`
	CustomerEmail   string      `json:"customer_email,omitempty"`
	ShippingAddress string      `json:"shipping_address"`
	Phone           string      `json:"phone"`
	Status          string      `json:"status"`
	TotalVND        int64       `json:"total_vnd"`
	Items           []OrderItem `json:"items"`
	CreatedAt       time.Time   `json:"created_at"`
}

type OrderItem struct {
	ID           int64  `json:"id"`
	OrderID      int64  `json:"order_id"`
	ProductID    int64  `json:"product_id"`
	ProductName  string `json:"product_name"`
	Quantity     int    `json:"quantity"`
	UnitPriceVND int64  `json:"unit_price_vnd"`
}

type RegisterRequest struct {
	Username string `json:"username" binding:"required,min=3,max=40"`
	Email    string `json:"email" binding:"required,email,max=120"`
	FullName string `json:"full_name" binding:"required,min=2,max=100"`
	Phone    string `json:"phone" binding:"required,min=9,max=20"`
	Password string `json:"password" binding:"required,min=8,max=72"`
}

type LoginRequest struct {
	Identifier string `json:"identifier"`
	Email      string `json:"email"`
	Password   string `json:"password" binding:"required"`
}

type ForgotPasswordRequest struct {
	Identifier string `json:"identifier" binding:"required,min=3,max=120"`
}

type ForgotVerifyRequest struct {
	Identifier string `json:"identifier" binding:"required,min=3,max=120"`
	OTP        string `json:"otp" binding:"required,len=6"`
}

type ForgotResetRequest struct {
	Identifier  string `json:"identifier" binding:"required,min=3,max=120"`
	OTP         string `json:"otp" binding:"required,len=6"`
	NewPassword string `json:"new_password" binding:"required,min=8,max=72"`
}

type GoogleAuthRequest struct {
	IDToken string `json:"id_token" binding:"required"`
}

type ProductInput struct {
	Name        string   `json:"name" binding:"required,min=2,max=150"`
	Category    string   `json:"category" binding:"required,min=2,max=60"`
	Description string   `json:"description" binding:"max=1000"`
	PriceVND    int64    `json:"price_vnd" binding:"required,gt=0"`
	Stock       int      `json:"stock" binding:"gte=0"`
	ImageURL    string   `json:"image_url" binding:"max=500"`
	Images      []string `json:"images"`
}

type CreateOrderItemInput struct {
	ProductID int64 `json:"product_id" binding:"required,gt=0"`
	Quantity  int   `json:"quantity" binding:"required,gt=0,lte=50"`
}

type CreateOrderRequest struct {
	ShippingAddress string                 `json:"shipping_address" binding:"required,min=5,max=300"`
	Phone           string                 `json:"phone" binding:"required,min=8,max=20"`
	Items           []CreateOrderItemInput `json:"items" binding:"required,min=1,dive"`
}

type BlogPost struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Slug        string    `json:"slug"`
	Category    string    `json:"category"`
	Excerpt     string    `json:"excerpt"`
	Content     string    `json:"content"`
	ImageURL    string    `json:"image_url"`
	ReadMinutes int       `json:"read_minutes"`
	CreatedAt   time.Time `json:"created_at"`
}

type BlogPostInput struct {
	Title       string `json:"title" binding:"required,min=4,max=200"`
	Category    string `json:"category" binding:"required,min=2,max=60"`
	Excerpt     string `json:"excerpt" binding:"required,min=10,max=400"`
	Content     string `json:"content" binding:"required,min=20,max=10000"`
	ImageURL    string `json:"image_url" binding:"max=500"`
	ReadMinutes int    `json:"read_minutes" binding:"gte=1,lte=60"`
}
