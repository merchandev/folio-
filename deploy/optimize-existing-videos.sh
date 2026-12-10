#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# Run after a backup. The worker preserves the published video until its
# optimized replacement is complete; failed jobs are not silently requeued.
docker compose -p "${COMPOSE_PROJECT_NAME:-folio-production}" -f compose.yaml -f compose.production.yaml exec -T db psql -U folio -d folio -v ON_ERROR_STOP=1 -c "
with queued as (
  update users set video_pending=video,video_status='queued',video_error=null,video_requested_at=now()
  where video is not null and not video_optimized and video_pending is null and (video_status is null or video_status='ready')
  returning id
) select count(*) as videos_queued from queued;
" < /dev/null
