#!/usr/bin/env bash
# Encrypted backup of the database and of the uploads (delivery photos, signatures, receipts, documents).
#
# Encrypted with age (https://age-encryption.org, `apt install age`) for BACKUP_AGE_RECIPIENT, a public key: this server
# can write backups but cannot read them. Make the key pair on your own computer (`age-keygen -o cn-backup-key.txt`),
# keep that file safe and away from the server (without it no backup opens), and put the "age1..." public key in .env.
# With BACKUP_REMOTE (an rclone remote, e.g. "b2:cn-backups") each backup is also copied off this server; give that
# bucket its own retention rule.
#
# Run from the project folder, daily from cron (crontab -e, as a user that can run docker):
#   15 3 * * * cd /opt/cn-deliveries && ./deploy/backup.sh >> backup.log 2>&1
# Restore, on a running stack:
#   age -d -i cn-backup-key.txt db-<time>.dump.age | docker compose exec -T db pg_restore -U cn -d cn_tms --clean --if-exists
#   age -d -i cn-backup-key.txt uploads-<time>.tar.gz.age | docker compose exec -T app tar -C /app -xzf -
set -euo pipefail
cd "$(dirname "$0")/.."

# A setting from the environment, else from .env.
setting() {
  local value="${!1:-}"
  if [[ -z "$value" && -f .env ]]; then
    value="$(grep -E "^$1=" .env | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')" || true
  fi
  printf '%s' "$value"
}

recipient="$(setting BACKUP_AGE_RECIPIENT)"
remote="$(setting BACKUP_REMOTE)"
keep="$(setting BACKUP_KEEP_DAYS)"
keep="${keep:-14}"
dir="$(setting BACKUP_DIR)"
dir="${dir:-/var/backups/cn-deliveries}"

[[ "$recipient" == age1* ]] || { echo "BACKUP_AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 1; }
command -v age > /dev/null || { echo "age is not installed (apt install age)" >&2; exit 1; }
[[ "$keep" =~ ^[0-9]+$ ]] || { echo "BACKUP_KEEP_DAYS must be a number of days" >&2; exit 1; }

umask 077
mkdir -p "$dir"
stamp="$(date -u +%Y%m%d-%H%M%S)"
db="$dir/db-$stamp.dump.age"
uploads="$dir/uploads-$stamp.tar.gz.age"
trap 'rm -f "$db.part" "$uploads.part"' EXIT

docker compose exec -T db pg_dump -U cn -d cn_tms --format=custom | age -r "$recipient" > "$db.part"
docker compose exec -T app tar -C /app -czf - uploads | age -r "$recipient" > "$uploads.part"
# A failed dump already stops the script (pipefail); an almost empty file would still mean something is wrong.
if (( $(wc -c < "$db.part") < 1000 )); then echo "the database backup is too small, something went wrong" >&2; exit 1; fi
mv "$db.part" "$db"
mv "$uploads.part" "$uploads"

if [[ -n "$remote" ]]; then
  command -v rclone > /dev/null || { echo "BACKUP_REMOTE is set but rclone is not installed" >&2; exit 1; }
  rclone copy "$dir" "$remote" --include "*-$stamp.*"
fi
find "$dir" -name '*.age' -mtime +"$keep" -delete
echo "$(date -u +%FT%TZ) backup done: $db, $uploads${remote:+, copied to $remote}"
