#!/usr/bin/env bash
set -euo pipefail

SITE='capitolo30.tommasoberti.com'
BASE="/srv/webapps/${SITE}"
DEST="/srv/backups/chapter30"
STAMP="$(date +%F-%H%M%S)"
ENV_FILE="${BASE}/backend/shared/.env"

set -a
source "$ENV_FILE"
set +a
mkdir -p "$DEST/daily"
mongodump --uri "$MONGODB_URI" --db "$MONGODB_DB_NAME" --archive="${DEST}/daily/mongo-${STAMP}.archive.gz" --gzip
tar -C "${BASE}/backend/shared" -czf "${DEST}/daily/media-${STAMP}.tar.gz" media
find "$DEST/daily" -type f -mtime +7 -delete
