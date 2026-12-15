BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT CONNECT ON DATABASE gruman_ai
TO gruman_auth_user;

GRANT USAGE ON SCHEMA gruman_security
TO gruman_auth_user;

GRANT EXECUTE ON FUNCTION
gruman_security.reserve_otp_operation(
  TEXT, TEXT, TEXT, TEXT
)
TO gruman_auth_user;

GRANT EXECUTE ON FUNCTION
gruman_security.issue_guarded_registration_otp(
  UUID, UUID, TEXT, TEXT
)
TO gruman_auth_user;

GRANT EXECUTE ON FUNCTION
gruman_security.register_guarded_user(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT
)
TO gruman_auth_user;

DO $$
DECLARE
  v_function RECORD;
  v_count INTEGER := 0;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname = 'gruman_auth_user'
      AND (
        rolcanlogin
        OR rolsuper
        OR rolcreatedb
        OR rolcreaterole
        OR rolreplication
        OR rolbypassrls
        OR rolinherit
      )
  ) THEN
    RAISE EXCEPTION 'Unsafe authentication role attributes';
  END IF;

  FOR v_function IN
    SELECT p.oid, p.proname, n.nspname
    FROM pg_proc p
    JOIN pg_namespace n
      ON n.oid = p.pronamespace
    WHERE n.nspname IN (
      'public',
      'gruman_security'
    )
    AND has_function_privilege(
      'gruman_auth_user',
      p.oid,
      'EXECUTE'
    )
  LOOP
    IF v_function.nspname <> 'gruman_security'
       OR v_function.proname NOT IN (
         'reserve_otp_operation',
         'issue_guarded_registration_otp',
         'register_guarded_user'
       )
    THEN
      RAISE EXCEPTION
        'Unexpected authentication function privilege';
    END IF;

    v_count := v_count + 1;
  END LOOP;

  IF v_count <> 3 THEN
    RAISE EXCEPTION
      'Authentication function allowlist mismatch';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n
      ON n.oid = c.relnamespace
    WHERE n.nspname IN (
      'public',
      'gruman_security'
    )
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    AND (
      has_table_privilege(
        'gruman_auth_user',
        c.oid,
        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
      )
      OR has_any_column_privilege(
        'gruman_auth_user',
        c.oid,
        'SELECT,INSERT,UPDATE,REFERENCES'
      )
    )
  ) THEN
    RAISE EXCEPTION
      'Unexpected direct authentication table access';
  END IF;

  IF has_schema_privilege(
    'gruman_auth_user',
    'gruman_security',
    'CREATE'
  ) OR has_schema_privilege(
    'gruman_auth_user',
    'public',
    'USAGE,CREATE'
  ) THEN
    RAISE EXCEPTION
      'Unexpected authentication schema privilege';
  END IF;

  RAISE NOTICE
    'Authentication permission allowlist: PASS';
END;
$$;

COMMIT;
