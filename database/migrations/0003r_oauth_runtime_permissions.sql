BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT EXECUTE ON FUNCTION
  gruman_security.create_oauth_transaction(
    TEXT, TEXT, TEXT, TEXT, TEXT
  ),
  gruman_security.consume_oauth_transaction(
    TEXT, TEXT
  )
TO gruman_auth_user;

DO $$
DECLARE
  v_role TEXT;
  v_function TEXT;
BEGIN
  FOREACH v_function IN ARRAY ARRAY[
    'gruman_security.create_oauth_transaction(text,text,text,text,text)',
    'gruman_security.consume_oauth_transaction(text,text)'
  ]
  LOOP
    IF NOT has_function_privilege(
      'gruman_auth_user',
      v_function,
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Missing OAuth permission';
    END IF;

    FOREACH v_role IN ARRAY ARRAY[
      'gruman_app_user',
      'gruman_worker_user',
      'gruman_webhook_ingestor'
    ]
    LOOP
      IF has_function_privilege(
        v_role,
        v_function,
        'EXECUTE'
      ) THEN
        RAISE EXCEPTION 'Unauthorized OAuth permission';
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'OAuth function permission isolation: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_auth_user',
    'gruman_app_user',
    'gruman_worker_user',
    'gruman_webhook_ingestor'
  ]
  LOOP
    IF has_any_column_privilege(
      v_role,
      'gruman_security.oauth_transactions',
      'SELECT,INSERT,UPDATE,REFERENCES'
    )
    OR has_table_privilege(
      v_role,
      'gruman_security.oauth_transactions',
      'DELETE,TRUNCATE,TRIGGER'
    )
    THEN
      RAISE EXCEPTION 'Unauthorized direct table access';
    END IF;
  END LOOP;

  RAISE NOTICE 'OAuth direct table access blocked: PASS';
END;
$$;

COMMIT;
