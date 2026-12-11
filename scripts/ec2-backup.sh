#!/usr/bin/env sh
# Automated Zero-Cost Backup Script for Ding Dang Crochet on AWS EC2
# Dumps PostgreSQL database + compresses uploaded images volume with 7-day rotation.
# Usage:
#   sh scripts/ec2-backup.sh
# Cron example (daily at 02:00 UTC):
#   0 2 * * * cd /home/ubuntu/ding-dang-crochet && sh scripts/ec2-backup.sh >> /home/ubuntu/backups/backup.log 2>&1

set -eu

PROJECT_DIR="${PROJECT_DIR:-/home/ubuntu/ding-dang-crochet}"
BACKUP_DIR="${BACKUP_DIR:-/home/ubuntu/backups/ding-dang-crochet}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

if [ ! -f .env ]; then
  echo "[BACKUP] ERROR: .env not found in $PROJECT_DIR" >&2
  exit 1
fi

set -a
. ./.env
set +a

DB_FILE="$BACKUP_DIR/db_${TIMESTAMP}.sql.gz"
UPLOADS_FILE="$BACKUP_DIR/uploads_${TIMESTAMP}.tar.gz"

echo "[BACKUP] Starting PostgreSQL dump -> $DB_FILE"
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists | gzip -9 > "$DB_FILE"

echo "[BACKUP] Archiving uploads volume -> $UPLOADS_FILE"
docker run --rm \
  -v ding-dang-crochet_uploads_prod:/data:ro \
  -v "$BACKUP_DIR:/backup" \
  alpine:3.21 \
  tar -czf "/backup/uploads_${TIMESTAMP}.tar.gz" -C /data .

echo "[BACKUP] Pruning backups older than ${RETENTION_DAYS} days"
find "$BACKUP_DIR" -type f \( -name "db_*.sql.gz" -o -name "uploads_*.tar.gz" \) -mtime +"$RETENTION_DAYS" -delete

echo "[BACKUP] Completed successfully:"
ls -lh "$DB_FILE" "$UPLOADS_FILE"
