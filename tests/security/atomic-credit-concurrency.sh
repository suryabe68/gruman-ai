#!/usr/bin/env bash

set -euo pipefail
umask 077

cd "$(dirname "$0")/../.."

BACKUP="$HOME/gruman-backups/gruman-before-credit-engine-20261216-172902.dump"

MIGRATION="database/migrations/0004b_atomic_credit_engine.sql"

CONTAINER="gruman-atomic-concurrency-$(date +%s)"

RESULT_DIR="$(mktemp -d)"

cleanup() {
    docker rm -f -v "$CONTAINER" \
        >/dev/null 2>&1 || true

    rm -rf "$RESULT_DIR"
}

trap cleanup EXIT

test -s "$BACKUP"
test -s "$MIGRATION"

test "$(shasum -a 256 "$BACKUP" | awk '{print $1}')" \
    = "629b450d12d62f10bf66e98f507113ec9beee9695b218021d223cb4bfca46714"

test "$(shasum -a 256 "$MIGRATION" | awk '{print $1}')" \
    = "1f9e9a68393589493bec12c6dbeb3c976d67b18a49932928cf95aada940df898"

echo "PASS: Input checksums"

IMAGE="$(docker inspect \
    --format '{{.Image}}' gruman-postgres)"

docker run -d \
    --name "$CONTAINER" \
    --network none \
    -e POSTGRES_USER=gruman_local_admin \
    -e POSTGRES_DB=gruman_ai \
    -e POSTGRES_HOST_AUTH_METHOD=trust \
    "$IMAGE" >/dev/null

db() {
    docker exec -i "$CONTAINER" \
        psql -X \
        -U gruman_local_admin \
        -d gruman_ai \
        -v ON_ERROR_STOP=1 \
        "$@"
}

READY=0

for i in $(seq 1 60); do
    if docker exec "$CONTAINER" \
        pg_isready \
        -U gruman_local_admin \
        -d gruman_ai >/dev/null 2>&1
    then
        READY=1
        break
    fi

    sleep 1
done

test "$READY" -eq 1

echo "PASS: Isolated database ready"

db <<'SQL'
CREATE ROLE gruman_security_admin NOLOGIN BYPASSRLS;
CREATE ROLE gruman_app_user NOLOGIN;
CREATE ROLE gruman_worker_user NOLOGIN;
CREATE ROLE gruman_webhook_ingestor NOLOGIN;
CREATE ROLE gruman_auth_user NOLOGIN;
SQL

docker exec -i "$CONTAINER" \
    pg_restore \
    -U gruman_local_admin \
    -d gruman_ai \
    --exit-on-error < "$BACKUP"

db < "$MIGRATION"

echo "PASS: Credit engine initialized"

USER_ID="$(db -Atc 'SELECT gen_random_uuid()')"

WORKSPACE_ID="$(db -Atc 'SELECT gen_random_uuid()')"

TOKEN="$(openssl rand -hex 32)"

echo "=== CREATE SYNTHETIC FIXTURE ==="

db \
    -v uid="$USER_ID" \
    -v wid="$WORKSPACE_ID" \
    -v token="$TOKEN" <<'SQL'

BEGIN;

INSERT INTO public.users (
    id,
    email,
    full_name,
    status,
    email_verified_at
)
VALUES (
    :'uid'::uuid,
    'concurrency-' || :'uid' || '@example.invalid',
    'Atomic Concurrency Test',
    'active',
    clock_timestamp()
);

INSERT INTO public.workspaces (
    id,
    owner_id,
    name,
    slug,
    credit_balance,
    reserved_credits
)
VALUES (
    :'wid'::uuid,
    :'uid'::uuid,
    'Atomic Concurrency Workspace',
    'concurrency-' || :'wid',
    100,
    0
);

INSERT INTO public.workspace_members (
    workspace_id,
    user_id,
    role
)
VALUES (
    :'wid'::uuid,
    :'uid'::uuid,
    'owner'
);

INSERT INTO public.user_sessions (
    user_id,
    session_token_hash,
    active_workspace_id,
    expires_at,
    absolute_expires_at
)
VALUES (
    :'uid'::uuid,
    encode(
        sha256(convert_to(:'token', 'UTF8')),
        'hex'
    ),
    :'wid'::uuid,
    clock_timestamp() + interval '1 hour',
    clock_timestamp() + interval '1 day'
);

COMMIT;

SQL

echo "=== RUN 10 PARALLEL RESERVATIONS ==="

PIDS=()

for i in $(seq 1 10); do

    (
        if db \
            -At \
            -v wid="$WORKSPACE_ID" \
            -v token="$TOKEN" \
            -v key="concurrency_request_$i" \
            > "$RESULT_DIR/$i.out" \
            2> "$RESULT_DIR/$i.err" <<'SQL'

SELECT gruman_security.reserve_generation_credits(
    :'token',
    :'wid'::uuid,
    gen_random_uuid(),
    30,
    :'key'
);

SQL
        then
            echo "ACCEPTED" > "$RESULT_DIR/$i.status"

        elif grep -q \
            'ERROR:.*Insufficient credits' \
            "$RESULT_DIR/$i.err"
        then
            echo "REJECTED" > "$RESULT_DIR/$i.status"

        else
            echo "UNEXPECTED_ERROR" \
                > "$RESULT_DIR/$i.status"
        fi
    ) &

    PIDS+=("$!")

done

for pid in "${PIDS[@]}"; do
    wait "$pid"
done

ACCEPTED="$(grep -l '^ACCEPTED$' \
    "$RESULT_DIR"/*.status | wc -l | tr -d ' ')"

REJECTED="$(grep -l '^REJECTED$' \
    "$RESULT_DIR"/*.status | wc -l | tr -d ' ')"

echo "Accepted: $ACCEPTED"
echo "Rejected: $REJECTED"

if grep -q '^UNEXPECTED_ERROR$' \
    "$RESULT_DIR"/*.status
then
    echo "FAIL: Unexpected transaction error"

    for i in $(seq 1 10); do
        if grep -q '^UNEXPECTED_ERROR$' \
            "$RESULT_DIR/$i.status"
        then
            cat "$RESULT_DIR/$i.err"
        fi
    done

    exit 1
fi

test "$ACCEPTED" -eq 3
test "$REJECTED" -eq 7

echo "PASS 01: Concurrent overspending prevented"

echo "=== VERIFY ACCOUNTING ==="

ACCOUNTING="$(db -At \
    -v wid="$WORKSPACE_ID" <<'SQL'

SELECT
    credit_balance || ':' ||
    reserved_credits || ':' ||
    (credit_balance - reserved_credits)
FROM public.workspaces
WHERE id = :'wid'::uuid;

SQL
)"

test "$ACCOUNTING" = "100:90:10"

echo "PASS 02: Balance 100, reserved 90, available 10"

RESERVATIONS="$(db -At \
    -v wid="$WORKSPACE_ID" <<'SQL'

SELECT count(*)
FROM public.credit_reservations
WHERE workspace_id = :'wid'::uuid
AND status = 'reserved';

SQL
)"

test "$RESERVATIONS" -eq 3

echo "PASS 03: Exactly three reservations"

LEDGER="$(db -At \
    -v wid="$WORKSPACE_ID" <<'SQL'

SELECT
    count(*) || ':' ||
    coalesce(sum(credit_delta), 0) || ':' ||
    coalesce(sum(reserved_delta), 0)
FROM public.credit_ledger_entries
WHERE workspace_id = :'wid'::uuid;

SQL
)"

test "$LEDGER" = "3:0:90"

echo "PASS 04: Ledger reconciliation"

OPERATIONS="$(db -At \
    -v wid="$WORKSPACE_ID" <<'SQL'

SELECT count(*)
FROM public.credit_engine_operations
WHERE workspace_id = :'wid'::uuid;

SQL
)"

test "$OPERATIONS" -eq 3

echo "PASS 05: Durable operation reconciliation"

echo "=== RELEASE TEST RESERVATIONS ==="

db -v wid="$WORKSPACE_ID" <<'SQL'

SELECT gruman_security.resolve_generation_credits(
    workspace_id,
    id,
    0,
    'release_' || replace(id::text, '-', '')
)
FROM public.credit_reservations
WHERE workspace_id = :'wid'::uuid
AND status = 'reserved';

SQL

FINAL_ACCOUNTING="$(db -At \
    -v wid="$WORKSPACE_ID" <<'SQL'

SELECT
    credit_balance || ':' ||
    reserved_credits
FROM public.workspaces
WHERE id = :'wid'::uuid;

SQL
)"

test "$FINAL_ACCOUNTING" = "100:0"

echo "PASS 06: All unused credits restored"

echo "=== CLEANUP ==="

cleanup
trap - EXIT

echo "PASS: Isolated test environment removed"

docker ps \
    --filter "name=^/gruman-postgres$" \
    --format '{{.Names}} | {{.Status}}'

echo "===================================="
echo "ATOMIC CONCURRENCY TESTS: 6/6 PASSED"
echo "===================================="