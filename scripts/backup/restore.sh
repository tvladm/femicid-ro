#!/usr/bin/env bash
# Restores a backup made by backup.sh into a database that already has the
# schema (supabase db push on a new Supabase project). Run it from a trusted
# machine; it needs the PRIVATE age key.
#
#   RESTORE_DATABASE_URL  target connection string (postgres role, session mode)
#   AGE_IDENTITY          path to the age private key file
#   PSQL                  psql command, default "psql"
#
#   scripts/backup/restore.sh femicid-YYYYMMDDTHHMMSSZ.sql.gz.age
#
# The target's own femicid data (settings rows created by the migrations) is
# replaced; counties come from the migrations. Triggers are off while loading
# (session_replication_role = replica), as in Supabase's restore guide, so
# rows that reference each other load in any order. One transaction: on any
# error nothing is changed.
set -euo pipefail

: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL is not set}"
: "${AGE_IDENTITY:?AGE_IDENTITY is not set}"
backup="${1:?backup file}"

{
  echo "SET session_replication_role = replica;"
  echo "DO \$\$ DECLARE t text; BEGIN
    FOR t IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
             WHERE schemaname = 'femicid' AND tablename NOT IN ('counties') LOOP
      EXECUTE 'DELETE FROM ' || t;
    END LOOP;
    DELETE FROM auth.mfa_factors; DELETE FROM auth.identities; DELETE FROM auth.users;
  END \$\$;"
  age -d -i "$AGE_IDENTITY" "$backup" | gunzip
  echo "SET session_replication_role = DEFAULT;"
} | ${PSQL:-psql} "$RESTORE_DATABASE_URL" --single-transaction --set ON_ERROR_STOP=1 --quiet --no-psqlrc >/dev/null

echo "Restored $(basename "$backup")."
