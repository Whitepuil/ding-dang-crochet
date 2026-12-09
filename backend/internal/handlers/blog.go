package handlers

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type BlogHandler struct {
	DB *pgxpool.Pool
}

func (h *BlogHandler) List(c *gin.Context) {
	category := strings.TrimSpace(c.Query("category"))
	var (
		rows pgx.Rows
		err  error
	)
	if category != "" && category != "all" {
		rows, err = h.DB.Query(c.Request.Context(),
			`SELECT id, title, slug, category, excerpt, content, image_url, read_minutes, created_at
			 FROM blog_posts WHERE category = $1 ORDER BY id DESC`,
			category,
		)
	} else {
		rows, err = h.DB.Query(c.Request.Context(),
			`SELECT id, title, slug, category, excerpt, content, image_url, read_minutes, created_at
			 FROM blog_posts ORDER BY id DESC`,
		)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load blog posts"})
		return
	}
	defer rows.Close()

	posts := make([]models.BlogPost, 0)
	for rows.Next() {
		var p models.BlogPost
		if err := rows.Scan(&p.ID, &p.Title, &p.Slug, &p.Category, &p.Excerpt, &p.Content, &p.ImageURL, &p.ReadMinutes, &p.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan blog post"})
			return
		}
		posts = append(posts, p)
	}

	c.JSON(http.StatusOK, gin.H{"posts": posts})
}

func (h *BlogHandler) GetByID(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid post id"})
		return
	}

	var p models.BlogPost
	err = h.DB.QueryRow(c.Request.Context(),
		`SELECT id, title, slug, category, excerpt, content, image_url, read_minutes, created_at
		 FROM blog_posts WHERE id = $1`,
		id,
	).Scan(&p.ID, &p.Title, &p.Slug, &p.Category, &p.Excerpt, &p.Content, &p.ImageURL, &p.ReadMinutes, &p.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "post not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load post"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"post": p})
}

func (h *BlogHandler) Create(c *gin.Context) {
	var req models.BlogPostInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid blog post payload"})
		return
	}

	slug := fmt.Sprintf("post-%d", time.Now().UnixNano())
	readMin := req.ReadMinutes
	if readMin <= 0 {
		readMin = 5
	}

	var p models.BlogPost
	err := h.DB.QueryRow(c.Request.Context(),
		`INSERT INTO blog_posts (title, slug, category, excerpt, content, image_url, read_minutes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 RETURNING id, title, slug, category, excerpt, content, image_url, read_minutes, created_at`,
		strings.TrimSpace(req.Title),
		slug,
		strings.TrimSpace(req.Category),
		strings.TrimSpace(req.Excerpt),
		strings.TrimSpace(req.Content),
		strings.TrimSpace(req.ImageURL),
		readMin,
	).Scan(&p.ID, &p.Title, &p.Slug, &p.Category, &p.Excerpt, &p.Content, &p.ImageURL, &p.ReadMinutes, &p.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create blog post"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"post": p})
}

func (h *BlogHandler) Delete(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid post id"})
		return
	}

	tag, err := h.DB.Exec(c.Request.Context(), `DELETE FROM blog_posts WHERE id = $1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to delete blog post"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "post not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "post deleted"})
}
