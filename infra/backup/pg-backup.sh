#!/usr/bin/env bash
# Daily PostgreSQL backup for Arpeglow (docs/account-sync-design.md §11).
#
# 1. Finds the database container of the Compose project (labels, not a hard-coded name).
# 2. Runs `pg_dump -Fc` inside it, as the container's own POSTGRES_USER / POSTGRES_DB.
# 3. Checks the dump with `pg_restore --list`.
# 4. Uploads it to a Cloud Storage bucket with `gcloud storage cp`, or copies it to a local
#    directory (--local-dir, for drills and dry runs).
#
# Any failed step logs a line starting with "pg-backup: FAILED" and exits non-zero, so the
# systemd unit shows as failed. The script holds no secrets: the database password never
# leaves the container, and Cloud Storage access comes from the VM's service account
# (metadata server). Install and setup steps: docs/runbooks/backup.md.
#
# Configuration (environment; the systemd unit reads /etc/arpeglow/backup.env):
#   BACKUP_BUCKET    gs://bucket-name   required unless --local-dir is given
#   PG_CONTAINER     container name     optional; default: found by Compose labels below
#   COMPOSE_PROJECT  Compose project    default yt2-midi
#   DB_SERVICE       Compose service    default db
#   BACKUP_TMPDIR    scratch directory  default /var/tmp
#
# Usage:
#   pg-backup.sh                      dump and upload to $BACKUP_BUCKET
#   pg-backup.sh --local-dir DIR      dump and copy to DIR instead (no gcloud needed)

set -Eeuo pipefail

readonly NAME=pg-backup

log() { printf '%s: %s\n' "$NAME" "$*" >&2; }
die() { log "FAILED: $*"; exit 1; }
trap 'log "FAILED: command \"${BASH_COMMAND}\" exited with status $? (line ${LINENO})"' ERR

usage() { sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; }

local_dir=
while [ $# -gt 0 ]; do
  case "$1" in
    --local-dir)
      [ $# -ge 2 ] || die "--local-dir needs a directory"
      local_dir=$2
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
done

compose_project=${COMPOSE_PROJECT:-yt2-midi}
db_service=${DB_SERVICE:-db}
tmp_root=${BACKUP_TMPDIR:-/var/tmp}
bucket=${BACKUP_BUCKET:-}

if [ -n "$local_dir" ]; then
  [ -d "$local_dir" ] || die "local directory does not exist: $local_dir"
else
  [ -n "$bucket" ] || die "BACKUP_BUCKET is not set (expected gs://bucket-name)"
  case "$bucket" in
    gs://*) ;;
    *) die "BACKUP_BUCKET must look like gs://bucket-name, got: $bucket" ;;
  esac
  # Upload to the bucket root only: a destination with an object path needs
  # storage.objects.list, which the backup service account deliberately lacks.
  bucket=${bucket%/}
  case "${bucket#gs://}" in
    */*) die "BACKUP_BUCKET must be a bucket only, without a path: $bucket" ;;
  esac
  command -v gcloud >/dev/null 2>&1 || die "gcloud is not installed"
fi
command -v docker >/dev/null 2>&1 || die "docker is not installed"

# --- 1. Find the database container -------------------------------------------------------
container=${PG_CONTAINER:-}
if [ -z "$container" ]; then
  matches=$(docker ps \
    --filter "label=com.docker.compose.project=${compose_project}" \
    --filter "label=com.docker.compose.service=${db_service}" \
    --format '{{.Names}}') || die "docker ps failed"
  count=$(printf '%s' "$matches" | grep -c . || true)
  [ "$count" -eq 1 ] ||
    die "expected 1 running container for project=${compose_project} service=${db_service}, found ${count}; set PG_CONTAINER"
  container=$matches
fi
docker exec "$container" pg_isready -q ||
  die "database in container ${container} is not ready"

db_name=$(docker exec "$container" printenv POSTGRES_DB) ||
  die "cannot read POSTGRES_DB from container ${container}"
[ -n "$db_name" ] || die "POSTGRES_DB is empty in container ${container}"

# --- 2. Dump -----------------------------------------------------------------------------------
work=$(mktemp -d "${tmp_root%/}/arpeglow-backup.XXXXXX") || die "cannot create a temp directory in ${tmp_root}"
cleanup() { rm -rf -- "$work"; }
trap cleanup EXIT

# Unique, sortable object name. The bucket's lifecycle rule deletes it after 7 days; the
# service account cannot overwrite or delete objects itself.
stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="${work}/arpeglow-${db_name}-${stamp}.dump"

log "dumping database ${db_name} from container ${container}"
# Single quotes on purpose: the variables expand inside the container, so the user and
# database come from the container's own environment.
# shellcheck disable=SC2016
docker exec "$container" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$file" ||
  die "pg_dump failed"

size=$(stat -c %s "$file")
[ "$size" -gt 0 ] || die "dump is empty"

# --- 3. Check the archive is readable ---------------------------------------------------------
entries=$(docker exec -i "$container" pg_restore --list <"$file" | grep -c -v '^;' || true)
[ "$entries" -gt 0 ] || die "pg_restore --list found no entries in the dump"
log "dump ok: $(basename "$file"), ${size} bytes, ${entries} archive entries"

# --- 4. Upload or copy -------------------------------------------------------------------------
if [ -n "$local_dir" ]; then
  cp -- "$file" "${local_dir%/}/" || die "copy to ${local_dir} failed"
  log "copied to ${local_dir%/}/$(basename "$file")"
else
  # Parallel composite uploads need storage.objects.delete and storage.buckets.get; keep
  # them off so roles/storage.objectCreator on the bucket is enough.
  export CLOUDSDK_STORAGE_PARALLEL_COMPOSITE_UPLOAD_ENABLED=False
  gcloud storage cp --quiet "$file" "${bucket}/" || die "upload to ${bucket} failed"
  log "uploaded to ${bucket}/$(basename "$file")"
fi

log "done"
