package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ProductHandler struct {
	DB *pgxpool.Pool
}

func normalizeProductImages(imageURL string, images []string) (string, []string) {
	clean := make([]string, 0, len(images)+1)
	seen := make(map[string]bool)
	for _, raw := range images {
		u := strings.TrimSpace(raw)
		if u != "" && !seen[u] {
			seen[u] = true
			clean = append(clean, u)
		}
	}
	trimmedPrimary := strings.TrimSpace(imageURL)
	if trimmedPrimary != "" && !seen[trimmedPrimary] {
		clean = append([]string{trimmedPrimary}, clean...)
	}
	if len(clean) == 0 {
		return "", []string{}
	}
	return clean[0], clean
}

func decodeImages(raw []byte, fallbackURL string) []string {
	var imgs []string
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &imgs)
	}
	if len(imgs) == 0 && fallbackURL != "" {
		return []string{fallbackURL}
	}
	if imgs == nil {
		return []string{}
	}
	return imgs
}

func (h *ProductHandler) List(c *gin.Context) {
	category := strings.TrimSpace(c.Query("category"))

	var (
		rows pgx.Rows
		err  error
	)
	if category != "" && category != "all" {
		rows, err = h.DB.Query(c.Request.Context(),
			`SELECT id, name, category, description, price_vnd, stock, image_url, images, created_at, updated_at
			 FROM products WHERE category = $1 ORDER BY id DESC`,
			category,
		)
	} else {
		rows, err = h.DB.Query(c.Request.Context(),
			`SELECT id, name, category, description, price_vnd, stock, image_url, images, created_at, updated_at
			 FROM products ORDER BY id DESC`,
		)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load products"})
		return
	}
	defer rows.Close()

	products := make([]models.Product, 0)
	for rows.Next() {
		var (
			p         models.Product
			rawImages []byte
		)
		if err := rows.Scan(&p.ID, &p.Name, &p.Category, &p.Description, &p.PriceVND, &p.Stock, &p.ImageURL, &rawImages, &p.CreatedAt, &p.UpdatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan product"})
			return
		}
		p.Images = decodeImages(rawImages, p.ImageURL)
		products = append(products, p)
	}

	c.JSON(http.StatusOK, gin.H{"products": products})
}

func (h *ProductHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid product id"})
		return
	}

	var (
		p         models.Product
		rawImages []byte
	)
	err = h.DB.QueryRow(c.Request.Context(),
		`SELECT id, name, category, description, price_vnd, stock, image_url, images, created_at, updated_at
		 FROM products WHERE id = $1`,
		id,
	).Scan(&p.ID, &p.Name, &p.Category, &p.Description, &p.PriceVND, &p.Stock, &p.ImageURL, &rawImages, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load product"})
		return
	}
	p.Images = decodeImages(rawImages, p.ImageURL)

	c.JSON(http.StatusOK, gin.H{"product": p})
}

func (h *ProductHandler) Create(c *gin.Context) {
	var req models.ProductInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid product payload"})
		return
	}

	primaryURL, images := normalizeProductImages(req.ImageURL, req.Images)
	if len(images) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Sản phẩm cần ít nhất 1 hình ảnh"})
		return
	}
	imagesJSON, _ := json.Marshal(images)

	var (
		p         models.Product
		rawImages []byte
	)
	err := h.DB.QueryRow(c.Request.Context(),
		`INSERT INTO products (name, category, description, price_vnd, stock, image_url, images)
		 VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
		 RETURNING id, name, category, description, price_vnd, stock, image_url, images, created_at, updated_at`,
		strings.TrimSpace(req.Name),
		strings.TrimSpace(req.Category),
		strings.TrimSpace(req.Description),
		req.PriceVND,
		req.Stock,
		primaryURL,
		string(imagesJSON),
	).Scan(&p.ID, &p.Name, &p.Category, &p.Description, &p.PriceVND, &p.Stock, &p.ImageURL, &rawImages, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create product"})
		return
	}
	p.Images = decodeImages(rawImages, p.ImageURL)

	c.JSON(http.StatusCreated, gin.H{"product": p})
}

func (h *ProductHandler) Update(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid product id"})
		return
	}

	var req models.ProductInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid product payload"})
		return
	}

	primaryURL, images := normalizeProductImages(req.ImageURL, req.Images)
	if len(images) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Sản phẩm cần ít nhất 1 hình ảnh"})
		return
	}
	imagesJSON, _ := json.Marshal(images)

	var (
		p         models.Product
		rawImages []byte
	)
	err = h.DB.QueryRow(c.Request.Context(),
		`UPDATE products
		 SET name = $1, category = $2, description = $3, price_vnd = $4, stock = $5, image_url = $6, images = $7::jsonb, updated_at = NOW()
		 WHERE id = $8
		 RETURNING id, name, category, description, price_vnd, stock, image_url, images, created_at, updated_at`,
		strings.TrimSpace(req.Name),
		strings.TrimSpace(req.Category),
		strings.TrimSpace(req.Description),
		req.PriceVND,
		req.Stock,
		primaryURL,
		string(imagesJSON),
		id,
	).Scan(&p.ID, &p.Name, &p.Category, &p.Description, &p.PriceVND, &p.Stock, &p.ImageURL, &rawImages, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update product"})
		return
	}
	p.Images = decodeImages(rawImages, p.ImageURL)

	c.JSON(http.StatusOK, gin.H{"product": p})
}

func (h *ProductHandler) Delete(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid product id"})
		return
	}

	tag, err := h.DB.Exec(c.Request.Context(), `DELETE FROM products WHERE id = $1`, id)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "cannot delete product referenced by existing orders"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "product deleted"})
}
