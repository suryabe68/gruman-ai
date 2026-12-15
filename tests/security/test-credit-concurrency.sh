#!/usr/bin/env bash

set -euo pipefail

CONTAINER="gruman-schema-test"

test "$(docker inspect -f '{{.State.Running}}' "$CONTAINER")" = "true"
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$CONTAINER")" = "none"

db() {
    docker exec -i "$CONTAINER" sh -c \
    'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -w -qAt -h 127.0.0.1 -U gruman_local_admin -d gruman_ai -v ON_ERROR_STOP=1'
}

RUN_ID="$(openssl rand -hex 8)"
EMAIL="concurrency-${RUN_ID}@example.invalid"
SLUG="concurrency-${RUN_ID}"

cleanup() {
    db <<SQL
BEGIN;
DELETE FROM public.workspace_members
WHERE workspace_id IN (
    SELECT id FROM public.workspaces
    WHERE slug = '$SLUG'
);
DELETE FROM public.workspaces
WHERE slug = '$SLUG';
DELETE FROM public.users
WHERE email = '$EMAIL';
COMMIT;
SQL
}

trap cleanup EXIT

db <<SQL
BEGIN;

INSERT INTO public.users(email, full_name)
VALUES ('$EMAIL', 'Concurrency Test');

INSERT INTO public.workspaces(
    owner_id, name, slug, credit_balance
)
SELECT id, 'Concurrency Test', '$SLUG', 100
FROM public.users
WHERE email = '$EMAIL';

INSERT INTO public.workspace_members(
    workspace_id, user_id, role
)
SELECT id, owner_id, 'owner'
FROM public.workspaces
WHERE slug = '$SLUG';

COMMIT;
SQL

echo "Concurrency test fixtures: PASS"

RESULT_DIR="$(mktemp -d)"

reserve() {
    db <<SQL
WITH reservation AS (
    UPDATE public.workspaces
    SET reserved_credits = reserved_credits + 30
    WHERE slug = '$SLUG'
      AND credit_balance - reserved_credits >= 30
    RETURNING id
)
SELECT COUNT(*) FROM reservation;
SQL
}

PIDS=()

for i in $(seq 1 10)
do
    reserve > "$RESULT_DIR/$i" &
    PIDS+=("$!")
done

FAILED=0

for pid in "${PIDS[@]}"
do
    wait "$pid" || FAILED=1
done

if [ "$FAILED" -ne 0 ]; then
    rm -rf "$RESULT_DIR"
    echo "Concurrent request execution: FAIL"
    exit 1
fi

ACCEPTED="$(awk '{s += $1} END {print s+0}' "$RESULT_DIR"/*)"

rm -rf "$RESULT_DIR"

REJECTED="$((10 - ACCEPTED))"

BALANCE="$(db <<SQL
SELECT credit_balance || ':' || reserved_credits
FROM public.workspaces
WHERE slug = '$SLUG';
SQL
)"

echo "Concurrent requests: 10"
echo "Accepted reservations: $ACCEPTED"
echo "Rejected reservations: $REJECTED"
echo "Final balance:reserved: $BALANCE"

test "$ACCEPTED" = "3"
test "$REJECTED" = "7"
test "$BALANCE" = "100:90"

cleanup
trap - EXIT

echo "Test fixtures removed: PASS"
echo "CONCURRENT CREDIT UPDATE TEST: PASS"
