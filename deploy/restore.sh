#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/home/backups}"
VOLUME="${STS_SQLITE_VOLUME:-sts_sqlite}"
FILE=""

usage() {
  cat <<EOF
Usage: $(basename "$0") <backup file>

Replace the production SQLite database with a backup from $BACKUP_DIR.
Run 'ls $BACKUP_DIR' to see the available backups.

Options:
  -h, --help            Show this help message

Examples:
  $(basename "$0") prod.db.20261201-120000-archive
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "$FILE" ]]; then
        echo "ERROR: give only one backup file." >&2
        exit 1
      fi
      FILE="$1"
      shift
      ;;
  esac
done

if [[ -z "$FILE" ]]; then
  usage >&2
  exit 1
fi

if [[ "$FILE" == */* ]]; then
  echo "ERROR: give the file name only. It is looked up in $BACKUP_DIR." >&2
  exit 1
fi

if [[ ! -f "$BACKUP_DIR/$FILE" ]]; then
  echo "ERROR: $BACKUP_DIR/$FILE not found." >&2
  exit 1
fi

echo "==> Check backup $FILE"
docker run --rm \
  -e FILE="$FILE" \
  -v "$BACKUP_DIR:/backups:ro" \
  alpine:3 sh -eu -c '
    apk add --no-cache sqlite >/dev/null
    cp "/backups/$FILE" /tmp/check.db

    check="$(sqlite3 /tmp/check.db "PRAGMA integrity_check;")"
    if [ "$check" != "ok" ]; then
      echo "integrity check failed: $check" >&2
      exit 1
    fi

    objects="$(sqlite3 /tmp/check.db "SELECT count(*) FROM sqlite_master;")"
    if [ "$objects" -eq 0 ]; then
      echo "the backup has an empty schema" >&2
      exit 1
    fi
  ' || {
  echo "ERROR: $FILE is not a valid backup. Nothing was changed." >&2
  exit 1
}

echo
echo "This will REPLACE the live database with $FILE."
echo "The app will be stopped while this runs."
read -r -p "Type 'yes' to continue: " answer || true
if [[ "${answer:-}" != yes ]]; then
  echo "Aborted. Nothing was changed."
  exit 1
fi

cd "$APP_DIR"
STS_IMAGE_TAG="${STS_IMAGE_TAG:-$(git rev-parse HEAD)}"
export STS_IMAGE_TAG

echo "==> Stop app"
docker compose stop sts

# Always bring the app back, even if the restore below fails
restart_app() {
  echo "==> Start app"
  docker compose start sts
}
trap restart_app EXIT

saved="before-restore-$(date +%Y%m%d-%H%M%S)"

echo "==> Restore $FILE"
docker run --rm \
  -e FILE="$FILE" \
  -e SAVED="$saved" \
  -v "$VOLUME:/data" \
  -v "$BACKUP_DIR:/backups" \
  alpine:3 sh -eu -c '
    apk add --no-cache sqlite >/dev/null

    # Keep the current db together with any journal files
    if ls /data/prod.db* >/dev/null 2>&1; then
      mkdir -p "/backups/$SAVED"
      cp /data/prod.db* "/backups/$SAVED"/
    fi

    cp "/backups/$FILE" /data/.restore.tmp

    # A leftover journal would be replayed into the restored db
    rm -f /data/prod.db-journal /data/prod.db-wal /data/prod.db-shm
    mv /data/.restore.tmp /data/prod.db

    check="$(sqlite3 -readonly /data/prod.db "PRAGMA integrity_check;")"
    if [ "$check" != "ok" ]; then
      echo "ERROR: restored database failed its integrity check: $check" >&2
      exit 1
    fi
  '

echo "Restored $FILE. The previous database was saved in $BACKUP_DIR/$saved"
