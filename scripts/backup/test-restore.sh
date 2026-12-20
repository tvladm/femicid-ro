#!/usr/bin/env bash
# Round trip on the local Supabase stack (npm run db:start; Docker):
# backup.sh from the local database -> a fresh database with the auth schema
# and all migrations -> restore.sh -> row counts compared table by table.
# Uses a throwaway age key and database. Nothing leaves the machine.
#
#   scripts/backup/test-restore.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

SOURCE="${TEST_SOURCE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
TARGET_DB="femicid_restore_test_$$"
TARGET="${SOURCE%/*}/$TARGET_DB"
PG17="docker run --rm -i --network host postgres:17"
work="$(mktemp -d)"
cleanup() { psql "$SOURCE" -qc "drop database if exists $TARGET_DB with (force)" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

age-keygen -o "$work/key.txt" 2>/dev/null
recipient="$(age-keygen -y "$work/key.txt")"

echo "1. Backup"
BACKUP_DATABASE_URL="$SOURCE" BACKUP_AGE_RECIPIENT="$recipient" PG_DUMP="$PG17 pg_dump" scripts/backup/backup.sh "$work/out"
file="$(ls "$work"/out/*.age)"
if gunzip -t <"$file" 2>/dev/null; then echo "The backup is not encrypted." >&2; exit 1; fi

echo "2. Fresh target: auth schema + migrations"
psql "$SOURCE" -qc "create database $TARGET_DB" >/dev/null
$PG17 pg_dump "$SOURCE" --schema-only --no-owner --no-privileges -n auth | psql "$TARGET" -q --set ON_ERROR_STOP=0 >/dev/null 2>"$work/auth-schema.log" || true
for m in supabase/migrations/*.sql; do psql "$TARGET" -q --set ON_ERROR_STOP=1 -f "$m" >/dev/null; done

echo "3. Restore"
RESTORE_DATABASE_URL="$TARGET" AGE_IDENTITY="$work/key.txt" PSQL="psql" scripts/backup/restore.sh "$file"

echo "4. Compare row counts"
counts() {
  psql "$1" -tA -c "select format('%s.%s', table_schema, table_name) from information_schema.tables
    where table_type = 'BASE TABLE' and (table_schema = 'femicid' and table_name not in ('counties', 'rate_limits')
      or (table_schema = 'auth' and table_name in ('users', 'identities', 'mfa_factors'))) order by 1" |
  while read -r t; do echo "$t $(psql "$1" -tA -c "select count(*) from $t")"; done
}
counts "$SOURCE" >"$work/source.txt"
counts "$TARGET" >"$work/target.txt"
if diff -u "$work/source.txt" "$work/target.txt"; then
  echo "All $(wc -l <"$work/source.txt") tables match ($(awk '{s+=$2} END {print s}' "$work/source.txt") rows)."
else
  echo "Row counts differ." >&2; exit 1
fi
