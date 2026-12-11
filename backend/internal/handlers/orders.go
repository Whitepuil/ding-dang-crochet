package handlers

import (
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/ding-dang-crochet/backend/internal/audit"
	"github.com/ding-dang-crochet/backend/internal/mailer"
	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type OrderHandler struct {
	DB                 *pgxpool.Pool
	Mailer             *mailer.Mailer
	AdminNotifyEmail   string
	VietQRBankID       string
	VietQRAccountNo    string
	VietQRAccountName  string
	SePayWebhookAPIKey string
}

var orderCodeRegex = regexp.MustCompile(`(?i)DDC(\d+)`)

func (h *OrderHandler) buildVietQRURL(amountVND int64, paymentCode string) string {
	if strings.TrimSpace(h.VietQRBankID) == "" || strings.TrimSpace(h.VietQRAccountNo) == "" {
		return ""
	}
	base := fmt.Sprintf("https://img.vietqr.io/image/%s-%s-compact2.png",
		url.PathEscape(strings.TrimSpace(h.VietQRBankID)),
		url.PathEscape(strings.TrimSpace(h.VietQRAccountNo)),
	)
	params := url.Values{}
	params.Set("amount", strconv.FormatInt(amountVND, 10))
	params.Set("addInfo", paymentCode)
	if strings.TrimSpace(h.VietQRAccountName) != "" {
		params.Set("accountName", strings.TrimSpace(h.VietQRAccountName))
	}
	return base + "?" + params.Encode()
}

func (h *OrderHandler) attachVietQRInfo(order *models.Order) {
	if order.PaymentMethod != "vietqr" {
		return
	}
	order.BankID = h.VietQRBankID
	order.AccountNo = h.VietQRAccountNo
	order.AccountName = h.VietQRAccountName
	order.VietQRURL = h.buildVietQRURL(order.TotalVND, order.PaymentCode)
}

func (h *OrderHandler) requestIP(c *gin.Context) string {
	if xff := c.GetHeader("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		if ip := strings.TrimSpace(parts[0]); ip != "" {
			return ip
		}
	}
	if xri := strings.TrimSpace(c.GetHeader("X-Real-IP")); xri != "" {
		return xri
	}
	return c.ClientIP()
}

func (h *OrderHandler) sendEmailAsync(fn func() error, label string) {
	if h.Mailer == nil {
		return
	}
	go func() {
		defer func() {
			if r := recover(); r != nil {
				log.Printf("[ORDER MAIL] panic in %s: %v", label, r)
			}
		}()
		if err := fn(); err != nil {
			log.Printf("[ORDER MAIL] %s failed: %v", label, err)
		}
	}()
}

// Create processes a checkout inside an atomic PostgreSQL transaction.
// Prices are always looked up from the database server-side to prevent price tampering.
func (h *OrderHandler) Create(c *gin.Context) {
	var req models.CreateOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order payload"})
		return
	}

	paymentMethod := req.PaymentMethod
	if paymentMethod == "" {
		paymentMethod = "cod"
	}
	if paymentMethod == "vietqr" && (strings.TrimSpace(h.VietQRBankID) == "" || strings.TrimSpace(h.VietQRAccountNo) == "") {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Thanh toán VietQR chưa được cấu hình trên máy chủ"})
		return
	}

	userID := c.GetInt64("userID")
	userEmail, _ := c.Get("userEmail")
	userRole, _ := c.Get("userRole")
	ctx := c.Request.Context()

	var customerName, customerEmail string
	_ = h.DB.QueryRow(ctx, `SELECT full_name, email FROM users WHERE id = $1`, userID).Scan(&customerName, &customerEmail)
	if customerEmail == "" {
		customerEmail, _ = userEmail.(string)
	}
	if customerName == "" {
		customerName = "Quý khách"
	}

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
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Sản phẩm %s chỉ còn %d trong kho", name, stock)})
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
		`INSERT INTO orders (user_id, shipping_address, phone, status, payment_method, payment_status, total_vnd)
		 VALUES ($1, $2, $3, 'pending', $4, 'unpaid', $5)
		 RETURNING id, user_id, shipping_address, phone, status, payment_method, payment_status, total_vnd, created_at`,
		userID,
		strings.TrimSpace(req.ShippingAddress),
		strings.TrimSpace(req.Phone),
		paymentMethod,
		totalVND,
	).Scan(
		&order.ID, &order.UserID, &order.ShippingAddress, &order.Phone,
		&order.Status, &order.PaymentMethod, &order.PaymentStatus,
		&order.TotalVND, &order.CreatedAt,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create order"})
		return
	}

	order.PaymentCode = fmt.Sprintf("DDC%d", order.ID)
	if _, err := tx.Exec(ctx, `UPDATE orders SET payment_code = $1 WHERE id = $2`, order.PaymentCode, order.ID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to assign payment code"})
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
	order.CustomerEmail = customerEmail
	h.attachVietQRInfo(&order)

	uid := userID
	roleStr, _ := userRole.(string)
	audit.Record(h.DB, audit.Entry{
		ActorID:    &uid,
		ActorEmail: customerEmail,
		ActorRole:  roleStr,
		Action:     "order_created",
		TargetType: "order",
		TargetID:   fmt.Sprintf("%d", order.ID),
		IPAddress:  h.requestIP(c),
		Status:     "success",
		Details:    fmt.Sprintf("Tạo đơn #%d (%s) — %s — %d VND", order.ID, order.PaymentCode, strings.ToUpper(order.PaymentMethod), order.TotalVND),
	})

	emailItems := make([]mailer.OrderEmailItem, 0, len(resolvedItems))
	for _, it := range resolvedItems {
		emailItems = append(emailItems, mailer.OrderEmailItem{
			ProductName:  it.ProductName,
			Quantity:     it.Quantity,
			UnitPriceVND: it.UnitPriceVND,
		})
	}
	if customerEmail != "" && !strings.HasSuffix(customerEmail, ".local") {
		h.sendEmailAsync(func() error {
			return h.Mailer.SendOrderConfirmation(
				customerEmail, customerName, order.ID, order.PaymentCode, order.PaymentMethod,
				order.ShippingAddress, order.Phone, order.TotalVND, emailItems,
				h.VietQRBankID, h.VietQRAccountNo, h.VietQRAccountName,
			)
		}, fmt.Sprintf("order#%d-customer", order.ID))
	}
	if h.AdminNotifyEmail != "" && !strings.HasSuffix(h.AdminNotifyEmail, ".local") {
		h.sendEmailAsync(func() error {
			return h.Mailer.SendNewOrderAdminAlert(
				h.AdminNotifyEmail, customerName, customerEmail, order.ID, order.PaymentCode,
				order.PaymentMethod, order.ShippingAddress, order.Phone, order.TotalVND,
			)
		}, fmt.Sprintf("order#%d-admin", order.ID))
	}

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
			`SELECT o.id, o.user_id, u.email, o.shipping_address, o.phone, o.status,
			        COALESCE(o.payment_method, 'cod'), COALESCE(o.payment_status, 'unpaid'),
			        COALESCE(o.payment_code, 'DDC' || o.id::text), o.paid_at, o.total_vnd, o.created_at
			 FROM orders o
			 JOIN users u ON u.id = o.user_id
			 ORDER BY o.id DESC`,
		)
	} else {
		rows, err = h.DB.Query(ctx,
			`SELECT o.id, o.user_id, u.email, o.shipping_address, o.phone, o.status,
			        COALESCE(o.payment_method, 'cod'), COALESCE(o.payment_status, 'unpaid'),
			        COALESCE(o.payment_code, 'DDC' || o.id::text), o.paid_at, o.total_vnd, o.created_at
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
		var (
			o      models.Order
			paidAt sql.NullTime
		)
		if err := rows.Scan(
			&o.ID, &o.UserID, &o.CustomerEmail, &o.ShippingAddress, &o.Phone, &o.Status,
			&o.PaymentMethod, &o.PaymentStatus, &o.PaymentCode, &paidAt, &o.TotalVND, &o.CreatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan order"})
			return
		}
		if paidAt.Valid {
			t := paidAt.Time
			o.PaidAt = &t
		}
		h.attachVietQRInfo(&o)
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

// PaymentStatus returns real-time VietQR payment state for frontend polling.
func (h *OrderHandler) PaymentStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order id"})
		return
	}

	userID := c.GetInt64("userID")
	role, _ := c.Get("userRole")

	var (
		o      models.Order
		paidAt sql.NullTime
	)
	err = h.DB.QueryRow(c.Request.Context(),
		`SELECT id, user_id, status, COALESCE(payment_method, 'cod'), COALESCE(payment_status, 'unpaid'),
		        COALESCE(payment_code, 'DDC' || id::text), paid_at, total_vnd, created_at
		 FROM orders WHERE id = $1`,
		id,
	).Scan(&o.ID, &o.UserID, &o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentCode, &paidAt, &o.TotalVND, &o.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to query order"})
		return
	}

	if role != "admin" && o.UserID != userID {
		c.JSON(http.StatusForbidden, gin.H{"error": "forbidden"})
		return
	}

	if paidAt.Valid {
		t := paidAt.Time
		o.PaidAt = &t
	}
	h.attachVietQRInfo(&o)

	c.JSON(http.StatusOK, gin.H{
		"id":             o.ID,
		"status":         o.Status,
		"payment_method": o.PaymentMethod,
		"payment_status": o.PaymentStatus,
		"payment_code":   o.PaymentCode,
		"paid_at":        o.PaidAt,
		"total_vnd":      o.TotalVND,
		"vietqr_url":     o.VietQRURL,
		"bank_id":        o.BankID,
		"account_no":     o.AccountNo,
		"account_name":   o.AccountName,
	})
}

// CancelByUser cancels a pending, unpaid order and restores product stock atomically.
func (h *OrderHandler) CancelByUser(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã đơn hàng không hợp lệ"})
		return
	}

	userID := c.GetInt64("userID")
	userEmail, _ := c.Get("userEmail")
	userRole, _ := c.Get("userRole")
	ctx := c.Request.Context()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể khởi tạo giao dịch"})
		return
	}
	defer tx.Rollback(ctx)

	var (
		ownerID       int64
		status        string
		paymentStatus string
		paymentCode   string
	)
	err = tx.QueryRow(ctx,
		`SELECT user_id, status, COALESCE(payment_status, 'unpaid'), COALESCE(payment_code, 'DDC' || id::text)
		 FROM orders WHERE id = $1 FOR UPDATE`,
		id,
	).Scan(&ownerID, &status, &paymentStatus, &paymentCode)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy đơn hàng"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi kiểm tra đơn hàng"})
		return
	}

	if ownerID != userID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bạn không có quyền hủy đơn hàng này"})
		return
	}
	if status != "pending" {
		c.JSON(http.StatusConflict, gin.H{"error": "Chỉ có thể hủy đơn hàng đang ở trạng thái Chờ xác nhận"})
		return
	}
	if paymentStatus == "paid" {
		c.JSON(http.StatusConflict, gin.H{"error": "Đơn hàng đã thanh toán không thể tự hủy. Vui lòng liên hệ shop để được hỗ trợ hoàn tiền."})
		return
	}

	if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'cancelled' WHERE id = $1`, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể hủy đơn hàng"})
		return
	}

	// Restore stock for all items in the cancelled order
	itemRows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể đọc chi tiết đơn hàng"})
		return
	}
	type restoreItem struct {
		productID int64
		qty       int
	}
	var toRestore []restoreItem
	for itemRows.Next() {
		var r restoreItem
		if err := itemRows.Scan(&r.productID, &r.qty); err != nil {
			itemRows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Lỗi đọc sản phẩm hoàn kho"})
			return
		}
		toRestore = append(toRestore, r)
	}
	itemRows.Close()

	for _, r := range toRestore {
		if _, err := tx.Exec(ctx,
			`UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2`,
			r.qty, r.productID,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể hoàn lại tồn kho"})
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Không thể xác nhận hủy đơn"})
		return
	}

	uid := userID
	emailStr, _ := userEmail.(string)
	roleStr, _ := userRole.(string)
	audit.Record(h.DB, audit.Entry{
		ActorID:    &uid,
		ActorEmail: emailStr,
		ActorRole:  roleStr,
		Action:     "order_cancelled_by_user",
		TargetType: "order",
		TargetID:   fmt.Sprintf("%d", id),
		IPAddress:  h.requestIP(c),
		Status:     "warning",
		Details:    fmt.Sprintf("Khách tự hủy đơn #%d (%s) và hoàn tồn kho %d dòng sản phẩm", id, paymentCode, len(toRestore)),
	})

	var fullName string
	_ = h.DB.QueryRow(ctx, `SELECT full_name FROM users WHERE id = $1`, userID).Scan(&fullName)
	if emailStr != "" && !strings.HasSuffix(emailStr, ".local") {
		h.sendEmailAsync(func() error {
			return h.Mailer.SendOrderStatusUpdate(emailStr, fullName, id, paymentCode, "cancelled")
		}, fmt.Sprintf("order#%d-user-cancel", id))
	}

	c.JSON(http.StatusOK, gin.H{"message": "Đã hủy đơn hàng và hoàn lại tồn kho", "id": id, "status": "cancelled"})
}

func (h *OrderHandler) UpdateStatus(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order id"})
		return
	}

	var req struct {
		Status        string `json:"status" binding:"required,oneof=pending confirmed shipped cancelled"`
		PaymentStatus string `json:"payment_status" binding:"omitempty,oneof=unpaid paid refunded"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "status must be one of: pending, confirmed, shipped, cancelled"})
		return
	}

	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to start transaction"})
		return
	}
	defer tx.Rollback(ctx)

	var (
		prevStatus        string
		prevPaymentStatus string
		paymentCode       string
		totalVND          int64
		customerEmail     string
		customerName      string
	)
	err = tx.QueryRow(ctx,
		`SELECT o.status, COALESCE(o.payment_status, 'unpaid'), COALESCE(o.payment_code, 'DDC' || o.id::text),
		        o.total_vnd, u.email, u.full_name
		 FROM orders o
		 JOIN users u ON u.id = o.user_id
		 WHERE o.id = $1 FOR UPDATE OF o`,
		id,
	).Scan(&prevStatus, &prevPaymentStatus, &paymentCode, &totalVND, &customerEmail, &customerName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load order"})
		return
	}

	nextPaymentStatus := prevPaymentStatus
	if req.PaymentStatus != "" {
		nextPaymentStatus = req.PaymentStatus
	}

	if nextPaymentStatus == "paid" && prevPaymentStatus != "paid" {
		_, err = tx.Exec(ctx,
			`UPDATE orders SET status = $1, payment_status = $2, paid_at = COALESCE(paid_at, NOW()) WHERE id = $3`,
			req.Status, nextPaymentStatus, id,
		)
	} else {
		_, err = tx.Exec(ctx,
			`UPDATE orders SET status = $1, payment_status = $2 WHERE id = $3`,
			req.Status, nextPaymentStatus, id,
		)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update order status"})
		return
	}

	// Restore stock when transitioning from non-cancelled to cancelled
	if prevStatus != "cancelled" && req.Status == "cancelled" {
		itemRows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1`, id)
		if err == nil {
			type restoreItem struct {
				productID int64
				qty       int
			}
			var items []restoreItem
			for itemRows.Next() {
				var r restoreItem
				if scanErr := itemRows.Scan(&r.productID, &r.qty); scanErr == nil {
					items = append(items, r)
				}
			}
			itemRows.Close()
			for _, r := range items {
				_, _ = tx.Exec(ctx, `UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2`, r.qty, r.productID)
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to commit status update"})
		return
	}

	adminID := c.GetInt64("userID")
	adminEmail, _ := c.Get("userEmail")
	adminEmailStr, _ := adminEmail.(string)
	audit.Record(h.DB, audit.Entry{
		ActorID:    &adminID,
		ActorEmail: adminEmailStr,
		ActorRole:  "admin",
		Action:     "order_status_updated",
		TargetType: "order",
		TargetID:   fmt.Sprintf("%d", id),
		IPAddress:  h.requestIP(c),
		Status:     "success",
		Details:    fmt.Sprintf("Đơn #%d (%s): trạng thái %s -> %s, thanh toán %s -> %s", id, paymentCode, prevStatus, req.Status, prevPaymentStatus, nextPaymentStatus),
	})

	if customerEmail != "" && !strings.HasSuffix(customerEmail, ".local") {
		if nextPaymentStatus == "paid" && prevPaymentStatus != "paid" {
			h.sendEmailAsync(func() error {
				return h.Mailer.SendOrderPaidConfirmation(customerEmail, customerName, id, paymentCode, totalVND)
			}, fmt.Sprintf("order#%d-manual-paid", id))
		} else if req.Status != prevStatus {
			h.sendEmailAsync(func() error {
				return h.Mailer.SendOrderStatusUpdate(customerEmail, customerName, id, paymentCode, req.Status)
			}, fmt.Sprintf("order#%d-status", id))
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":        "order status updated",
		"id":             id,
		"status":         req.Status,
		"payment_status": nextPaymentStatus,
	})
}

func extractSePayAPIKey(authHeader string) string {
	trimmed := strings.TrimSpace(authHeader)
	lower := strings.ToLower(trimmed)
	switch {
	case strings.HasPrefix(lower, "apikey "):
		return strings.TrimSpace(trimmed[7:])
	case strings.HasPrefix(lower, "bearer "):
		return strings.TrimSpace(trimmed[7:])
	default:
		return trimmed
	}
}

func ExtractOrderIDFromContent(code, content string) (int64, string, bool) {
	for _, candidate := range []string{code, content} {
		m := orderCodeRegex.FindStringSubmatch(candidate)
		if len(m) == 2 {
			id, err := strconv.ParseInt(m[1], 10, 64)
			if err == nil && id > 0 {
				return id, "DDC" + m[1], true
			}
		}
	}
	return 0, "", false
}

// SePayWebhook receives real-time bank transfer notifications from SePay.
// Protected by constant-time API Key verification and idempotent sepay_tx_id deduplication.
func (h *OrderHandler) SePayWebhook(c *gin.Context) {
	ip := h.requestIP(c)
	expectedKey := strings.TrimSpace(h.SePayWebhookAPIKey)
	if expectedKey == "" {
		c.JSON(http.StatusServiceUnavailable, gin.H{"success": false, "error": "webhook not configured"})
		return
	}

	providedKey := extractSePayAPIKey(c.GetHeader("Authorization"))
	if len(providedKey) != len(expectedKey) || subtle.ConstantTimeCompare([]byte(providedKey), []byte(expectedKey)) != 1 {
		audit.Record(h.DB, audit.Entry{
			ActorEmail: "sepay-webhook",
			ActorRole:  "webhook",
			Action:     "webhook_sepay_rejected",
			TargetType: "webhook",
			IPAddress:  ip,
			Status:     "blocked",
			Details:    "Sai hoặc thiếu Authorization Apikey từ SePay Webhook",
		})
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "unauthorized"})
		return
	}

	var req models.SePayWebhookPayload
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "invalid webhook payload"})
		return
	}

	// Ignore outgoing transfers
	if strings.ToLower(strings.TrimSpace(req.TransferType)) != "in" || req.TransferAmount <= 0 {
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "ignored non-incoming transfer"})
		return
	}

	orderID, matchedCode, ok := ExtractOrderIDFromContent(req.Code, req.Content+" "+req.Description)
	if !ok {
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "no matching DDC order code found"})
		return
	}

	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "db transaction error"})
		return
	}
	defer tx.Rollback(ctx)

	// Deduplicate by sepay_tx_id first
	if req.ID > 0 {
		var existingOrderID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM orders WHERE sepay_tx_id = $1`, req.ID).Scan(&existingOrderID); err == nil {
			c.JSON(http.StatusOK, gin.H{"success": true, "message": "transaction already processed", "order_id": existingOrderID})
			return
		}
	}

	var (
		status        string
		paymentStatus string
		totalVND      int64
		customerEmail string
		customerName  string
	)
	err = tx.QueryRow(ctx,
		`SELECT o.status, COALESCE(o.payment_status, 'unpaid'), o.total_vnd, u.email, u.full_name
		 FROM orders o
		 JOIN users u ON u.id = o.user_id
		 WHERE o.id = $1 FOR UPDATE OF o`,
		orderID,
	).Scan(&status, &paymentStatus, &totalVND, &customerEmail, &customerName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusOK, gin.H{"success": true, "message": "order not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "failed to query order"})
		return
	}

	if paymentStatus == "paid" {
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "order already paid", "order_id": orderID})
		return
	}

	if status == "cancelled" {
		audit.Record(h.DB, audit.Entry{
			ActorEmail: "sepay-webhook",
			ActorRole:  "webhook",
			Action:     "webhook_sepay_cancelled_order",
			TargetType: "order",
			TargetID:   fmt.Sprintf("%d", orderID),
			IPAddress:  ip,
			Status:     "warning",
			Details:    fmt.Sprintf("Nhận %d VND cho đơn đã hủy #%d (%s), tx=%d", req.TransferAmount, orderID, matchedCode, req.ID),
		})
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "order was cancelled, manual review required"})
		return
	}

	if req.TransferAmount < totalVND {
		audit.Record(h.DB, audit.Entry{
			ActorEmail: "sepay-webhook",
			ActorRole:  "webhook",
			Action:     "webhook_sepay_underpaid",
			TargetType: "order",
			TargetID:   fmt.Sprintf("%d", orderID),
			IPAddress:  ip,
			Status:     "warning",
			Details:    fmt.Sprintf("Chuyển thiếu tiền cho đơn #%d (%s): nhận %d / cần %d VND (tx=%d)", orderID, matchedCode, req.TransferAmount, totalVND, req.ID),
		})
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "underpaid transfer logged for review"})
		return
	}

	var txIDArg any
	if req.ID > 0 {
		txIDArg = req.ID
	}
	_, err = tx.Exec(ctx,
		`UPDATE orders
		 SET payment_status = 'paid',
		     status = CASE WHEN status = 'pending' THEN 'confirmed' ELSE status END,
		     paid_at = NOW(),
		     sepay_tx_id = COALESCE($1, sepay_tx_id)
		 WHERE id = $2`,
		txIDArg, orderID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "failed to mark order paid"})
		return
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "failed to commit payment"})
		return
	}

	audit.Record(h.DB, audit.Entry{
		ActorEmail: "sepay-webhook",
		ActorRole:  "webhook",
		Action:     "order_paid_sepay",
		TargetType: "order",
		TargetID:   fmt.Sprintf("%d", orderID),
		IPAddress:  ip,
		Status:     "success",
		Details:    fmt.Sprintf("SePay xác nhận thanh toán %d VND cho đơn #%d (%s) qua %s (tx=%d)", req.TransferAmount, orderID, matchedCode, req.Gateway, req.ID),
	})

	if customerEmail != "" && !strings.HasSuffix(customerEmail, ".local") {
		h.sendEmailAsync(func() error {
			return h.Mailer.SendOrderPaidConfirmation(customerEmail, customerName, orderID, matchedCode, req.TransferAmount)
		}, fmt.Sprintf("order#%d-sepay-customer", orderID))
	}
	if h.AdminNotifyEmail != "" && !strings.HasSuffix(h.AdminNotifyEmail, ".local") {
		h.sendEmailAsync(func() error {
			return h.Mailer.SendOrderPaidConfirmation(h.AdminNotifyEmail, "Admin (Khách: "+customerName+")", orderID, matchedCode, req.TransferAmount)
		}, fmt.Sprintf("order#%d-sepay-admin", orderID))
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "order_id": orderID, "payment_status": "paid"})
}
