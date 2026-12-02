#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/folio/current
destination="/opt/folio/backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$destination"
docker compose -p folio-production -f compose.yaml -f compose.production.yaml exec -T db pg_dump -U folio -d folio -Fc > "$destination/database.dump"
docker run --rm -v folio-production_uploads:/source:ro -v "$destination":/backup alpine:3.22 tar czf /backup/uploads.tar.gz -C /source .
git rev-parse HEAD > "$destination/commit.txt"
echo "Copia creada en $destination"
