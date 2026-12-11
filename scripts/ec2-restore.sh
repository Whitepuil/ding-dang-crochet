#!/usr/bin/env sh
# Disaster Recovery Restore Script for Ding Dang Crochet on AWS EC2
# Usage:
#   sh scripts/ec2-restore.sh /home/ubuntu/backups/ding-dang-crochet/db_YYYYMMDD_HHMMSS.sql.gz [uploads_YYYYMMDD_HHMMSS.tar.gz]

set -eu

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <db_backup.sql.gz> [uploads_backup.tar.gz]" >&2
  exit 1
fi

DB_FILE="$1"
UPLOADS_FILE="${2:-}"
PROJECT_DIR="${PROJECT_DIR:-/home/ubuntu/ding-dang-crochet}"

if [ ! -f "$DB_FILE" ]; then
  echo "[RESTORE] ERROR: DB backup file not found: $DB_FILE" >&2
  exit 1
fi

cd "$PROJECT_DIR"
set -a
. ./.env
set +a

echo "[RESTORE] Restoring PostgreSQL from $DB_FILE ..."
gunzip -c "$DB_FILE" | docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

if [ -n "$UPLOADS_FILE" ] && [ -f "$UPLOADS_FILE" ]; then
  echo "[RESTORE] Restoring uploads volume from $UPLOADS_FILE ..."
  UPLOADS_DIR="$(dirname "$UPLOADS_FILE")"
  UPLOADS_NAME="$(basename "$UPLOADS_FILE")"
  docker run --rm \
    -v ding-dang-crochet_uploads_prod:/data \
    -v "$UPLOADS_DIR:/backup:ro" \
    alpine:3.21 \
    sh -c "rm -rf /data/* && tar -xzf \"/backup/$UPLOADS_NAME\" -C /data"
fi

echo "[RESTORE] Completed successfully."
