BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE gruman_security.oauth_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  provider TEXT NOT NULL
    CHECK (provider = 'google'),

  state_hash TEXT NOT NULL UNIQUE
    CHECK (state_hash ~ '^[0-9a-f]{64}$'),

  nonce_hash TEXT NOT NULL
    CHECK (nonce_hash ~ '^[0-9a-f]{64}$'),

  browser_binding_hash TEXT NOT NULL
    CHECK (
      browser_binding_hash ~ '^[0-9a-f]{64}$'
    ),

  verifier_ciphertext TEXT NOT NULL
    CHECK (
      octet_length(verifier_ciphertext)
      BETWEEN 1 AND 1024
    ),

  redirect_path TEXT NOT NULL
    CHECK (
      redirect_path IN (
        '/workspace',
        '/studio',
        '/assets'
      )
    ),

  created_at TIMESTAMPTZ NOT NULL
    DEFAULT clock_timestamp(),

  expires_at TIMESTAMPTZ NOT NULL,

  consumed_at TIMESTAMPTZ,

  CONSTRAINT oauth_transaction_expiry_valid
    CHECK (
      expires_at > created_at
      AND expires_at <=
        created_at + INTERVAL '600 seconds'
    ),

  CONSTRAINT oauth_transaction_consumption_valid
    CHECK (
      consumed_at IS NULL
      OR (
        consumed_at >= created_at
        AND consumed_at < expires_at
      )
    )
);

ALTER TABLE gruman_security.oauth_transactions
OWNER TO gruman_security_admin;

CREATE INDEX oauth_transactions_expiry_idx
ON gruman_security.oauth_transactions (
  expires_at
);

REVOKE ALL
ON gruman_security.oauth_transactions
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
