package handlers

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type OrderHandler struct {
	DB *pgxpool.Pool
}

// Create processes a checkout inside an atomic PostgreSQL transaction.
// Prices are always looked up from the database server-side to prevent price tampering.
func (h *OrderHandler) Create(c *gin.Context) {
	var req models.CreateOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order payload"})
		return
	}

	userID := c.GetInt64("userID")
	ctx := c.Request.Context()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to start transaction"})
		return
	}
	defer tx.Rollback(ctx)

	var totalVND int64
	resolvedItems := make([]models.OrderItem, 0, len(req.Items))

	for _, item := range req.Items {
		var (
			name     string
			priceVND int64
			stock    int
		)
		err := tx.QueryRow(ctx,
			`SELECT name, price_vnd, stock FROM products WHERE id = $1 FOR UPDATE`,
			item.ProductID,
		).Scan(&name, &priceVND, &stock)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				c.JSON(http.StatusNotFound, gin.H{"error": fmt.Sprintf("product %d not found", item.ProductID)})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to fetch product"})
			return
		}

		if stock < item.Quantity {
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("insufficient stock for %s", name)})
			return
		}

		if _, err := tx.Exec(ctx,
			`UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2`,
			item.Quantity, item.ProductID,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update stock"})
			return
		}

		totalVND += priceVND * int64(item.Quantity)
		resolvedItems = append(resolvedItems, models.OrderItem{
			ProductID:    item.ProductID,
			ProductName:  name,
			Quantity:     item.Quantity,
			UnitPriceVND: priceVND,
		})
	}

	var order models.Order
	err = tx.QueryRow(ctx,
		`INSERT INTO orders (user_id, shipping_address, phone, status, total_vnd)
		 VALUES ($1, $2, $3, 'pending', $4)
		 RETURNING id, user_id, shipping_address, phone, status, total_vnd, created_at`,
		userID,
		strings.TrimSpace(req.ShippingAddress),
		strings.TrimSpace(req.Phone),
		totalVND,
	).Scan(&order.ID, &order.UserID, &order.ShippingAddress, &order.Phone, &order.Status, &order.TotalVND, &order.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create order"})
		return
	}

	for i := range resolvedItems {
		resolvedItems[i].OrderID = order.ID
		err := tx.QueryRow(ctx,
			`INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price_vnd)
			 VALUES ($1, $2, $3, $4, $5)
			 RETURNING id`,
			order.ID,
			resolvedItems[i].ProductID,
			resolvedItems[i].ProductName,
			resolvedItems[i].Quantity,
			resolvedItems[i].UnitPriceVND,
		).Scan(&resolvedItems[i].ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save order items"})
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to commit order"})
		return
	}

	order.Items = resolvedItems
	c.JSON(http.StatusCreated, gin.H{"order": order})
}

func (h *OrderHandler) List(c *gin.Context) {
	ctx := c.Request.Context()
	userID := c.GetInt64("userID")
	role, _ := c.Get("userRole")

	var (
		rows pgx.Rows
		err  error
	)
	if role == "admin" {
		rows, err = h.DB.Query(ctx,
			`SELECT o.id, o.user_id, u.email, o.shipping_address, o.phone, o.status, o.total_vnd, o.created_at
			 FROM orders o
			 JOIN users u ON u.id = o.user_id
			 ORDER BY o.id DESC`,
		)
	} else {
		rows, err = h.DB.Query(ctx,
			`SELECT o.id, o.user_id, u.email, o.shipping_address, o.phone, o.status, o.total_vnd, o.created_at
			 FROM orders o
			 JOIN users u ON u.id = o.user_id
			 WHERE o.user_id = $1
			 ORDER BY o.id DESC`,
			userID,
		)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load orders"})
		return
	}
	defer rows.Close()

	orders := make([]models.Order, 0)
	for rows.Next() {
		var o models.Order
		if err := rows.Scan(&o.ID, &o.UserID, &o.CustomerEmail, &o.ShippingAddress, &o.Phone, &o.Status, &o.TotalVND, &o.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan order"})
			return
		}
		orders = append(orders, o)
	}

	for i := range orders {
		itemRows, err := h.DB.Query(ctx,
			`SELECT id, order_id, product_id, product_name, quantity, unit_price_vnd
			 FROM order_items WHERE order_id = $1`,
			orders[i].ID,
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load order items"})
			return
		}
		items := make([]models.OrderItem, 0)
		for itemRows.Next() {
			var it models.OrderItem
			if err := itemRows.Scan(&it.ID, &it.OrderID, &it.ProductID, &it.ProductName, &it.Quantity, &it.UnitPriceVND); err != nil {
				itemRows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan order item"})
				return
			}
			items = append(items, it)
		}
		itemRows.Close()
		orders[i].Items = items
	}

	c.JSON(http.StatusOK, gin.H{"orders": orders})
}

func (h *OrderHandler) UpdateStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order id"})
		return
	}

	var req struct {
		Status string `json:"status" binding:"required,oneof=pending confirmed shipped cancelled"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "status must be one of: pending, confirmed, shipped, cancelled"})
		return
	}

	tag, err := h.DB.Exec(c.Request.Context(),
		`UPDATE orders SET status = $1 WHERE id = $2`,
		req.Status, id,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update order status"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "order status updated", "id": id, "status": req.Status})
}
