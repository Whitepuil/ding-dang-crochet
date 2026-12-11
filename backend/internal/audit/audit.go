package audit

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Entry struct {
	ActorID    *int64
	ActorEmail string
	ActorRole  string
	Action     string
	TargetType string
	TargetID   string
	IPAddress  string
	Status     string // success | warning | blocked
	Details    string
}

func Record(db *pgxpool.Pool, e Entry) {
	if db == nil {
		return
	}
	if e.ActorRole == "" {
		e.ActorRole = "anonymous"
	}
	if e.Status == "" {
		e.Status = "success"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	_, err := db.Exec(ctx,
		`INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, ip_address, status, details)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		e.ActorID,
		e.ActorEmail,
		e.ActorRole,
		e.Action,
		e.TargetType,
		e.TargetID,
		e.IPAddress,
		e.Status,
		e.Details,
	)
	if err != nil {
		log.Printf("[AUDIT] failed to write audit log (%s): %v", e.Action, err)
	}
}
