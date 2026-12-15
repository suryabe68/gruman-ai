#!/usr/bin/env bash

set -euo pipefail
umask 077

BACKUP_DIR="$HOME/.gruman-backups/20261215-153825"

cmp database/migration-order.txt \
    "$BACKUP_DIR/migration-order.txt"

shasum -a 256 -c \
    "$BACKUP_DIR/migration-checksums.sha256" >&2

COUNT=0

printf 'BEGIN;\n'
printf 'SET LOCAL lock_timeout = '\''10s'\'';\n'
printf 'SET LOCAL statement_timeout = '\''120s'\'';\n'

while IFS= read -r file
do
    if [ "$file" = "0000_roles_and_privileges.sql" ]; then
        continue
    fi

    test -s "database/migrations/$file"

    test "$(grep -c '^BEGIN;$' "database/migrations/$file")" = "1"
    test "$(grep -c '^COMMIT;$' "database/migrations/$file")" = "1"

    printf '\n-- Migration: %s\n' "$file"

    sed '/^BEGIN;$/d; /^COMMIT;$/d' \
        "database/migrations/$file"

    COUNT=$((COUNT + 1))

done < database/migration-order.txt

test "$COUNT" = "9"

printf '\n'

cat <<'SQL'
DO $$
BEGIN
    IF (
        SELECT COUNT(*)
        FROM pg_tables
        WHERE schemaname = 'public'
    ) <> 55 THEN
        RAISE EXCEPTION 'Unexpected table count';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace
    ) <> 539 THEN
        RAISE EXCEPTION 'Unexpected constraint count';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM pg_class
        WHERE relnamespace = 'public'::regnamespace
          AND relkind = 'r'
          AND relrowsecurity
          AND relforcerowsecurity
    ) <> 47 THEN
        RAISE EXCEPTION 'Unexpected forced RLS count';
    END IF;

    RAISE NOTICE 'Atomic migration inventory: PASS';
END;
$$;
SQL

printf '\nCOMMIT;\n'
