#!/usr/bin/env bash
# Encrypted data backup of the hosted database (deployment docs/DEPLOYMENT.md).
#
# Dumps the data of every femicid table plus the Supabase Auth tables needed
# to restore administrator accounts (users, identities, MFA factors), gzips it
# and encrypts it with age to the owner's PUBLIC key. Only the owner's private
# key can decrypt it. The schema itself comes from supabase/migrations.
#
#   BACKUP_DATABASE_URL   connection string with read access (session mode, port 5432)
#   BACKUP_AGE_RECIPIENT  age public key (age1...)
#   PG_DUMP               pg_dump command, default "pg_dump" (must match the server's major version)
#
#   scripts/backup/backup.sh <output-directory>
set -euo pipefail

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL is not set}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is not set}"
case "$BACKUP_AGE_RECIPIENT" in age1*) ;; *) echo "BACKUP_AGE_RECIPIENT must be an age public key (age1...)." >&2; exit 1 ;; esac
out="${1:?output directory}"
mkdir -p "$out"
file="$out/femicid-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.age"
tmp="$file.partial"
trap 'rm -f "$tmp"' EXIT

# shellcheck disable=SC2086
${PG_DUMP:-pg_dump} "$BACKUP_DATABASE_URL" --data-only --no-owner --no-privileges \
  -t 'femicid.*' -T femicid.counties -T femicid.rate_limits \
  -t auth.users -t auth.identities -t auth.mfa_factors \
  | gzip -9 | age -r "$BACKUP_AGE_RECIPIENT" -o "$tmp"

# A dump is never empty: it always contains the settings rows.
if [ "$(stat -c %s "$tmp")" -lt 1000 ]; then echo "Backup is suspiciously small." >&2; exit 1; fi
mv "$tmp" "$file"
trap - EXIT
echo "Wrote $(basename "$file") ($(stat -c %s "$file") bytes, encrypted)."
