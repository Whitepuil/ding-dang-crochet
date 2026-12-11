package handlers

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"

	"github.com/ding-dang-crochet/backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AuditHandler struct {
	DB *pgxpool.Pool
}

func (h *AuditHandler) List(c *gin.Context) {
	limit := 100
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 300 {
			limit = n
		}
	}
	statusFilter := strings.TrimSpace(c.Query("status"))
	actionFilter := strings.TrimSpace(c.Query("action"))

	query := `
		SELECT id, actor_id, actor_email, actor_role, action, target_type, target_id, ip_address, status, details, created_at
		FROM audit_logs
		WHERE ($1 = '' OR status = $1)
		  AND ($2 = '' OR action = $2)
		ORDER BY id DESC
		LIMIT $3`

	rows, err := h.DB.Query(c.Request.Context(), query, statusFilter, actionFilter, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load audit logs"})
		return
	}
	defer rows.Close()

	logs := make([]models.AuditLog, 0)
	for rows.Next() {
		var (
			item    models.AuditLog
			actorID sql.NullInt64
		)
		if err := rows.Scan(
			&item.ID, &actorID, &item.ActorEmail, &item.ActorRole,
			&item.Action, &item.TargetType, &item.TargetID,
			&item.IPAddress, &item.Status, &item.Details, &item.CreatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to scan audit log"})
			return
		}
		if actorID.Valid {
			id := actorID.Int64
			item.ActorID = &id
		}
		logs = append(logs, item)
	}

	c.JSON(http.StatusOK, gin.H{"logs": logs})
}
