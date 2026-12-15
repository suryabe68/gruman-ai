BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE ROLE gruman_auth_user
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS
    CONNECTION LIMIT 10;

REVOKE ALL ON DATABASE gruman_ai
FROM gruman_auth_user;

REVOKE ALL ON SCHEMA public
FROM gruman_auth_user;

REVOKE ALL ON SCHEMA gruman_security
FROM gruman_auth_user;

REVOKE ALL ON ALL TABLES IN SCHEMA public
FROM gruman_auth_user;

REVOKE ALL ON ALL TABLES IN SCHEMA gruman_security
FROM gruman_auth_user;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public
FROM gruman_auth_user;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public
FROM gruman_auth_user;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gruman_security
FROM gruman_auth_user;

ALTER ROLE gruman_auth_user
    SET statement_timeout = '15s';

ALTER ROLE gruman_auth_user
    SET lock_timeout = '5s';

ALTER ROLE gruman_auth_user
    SET idle_in_transaction_session_timeout = '15s';

ALTER ROLE gruman_auth_user
    SET search_path = pg_catalog, pg_temp;

DO $verification$
DECLARE
    v_role RECORD;
    v_table RECORD;
    v_function RECORD;
BEGIN

    SELECT *
    INTO STRICT v_role
    FROM pg_catalog.pg_roles
    WHERE rolname = 'gruman_auth_user';

    IF v_role.rolcanlogin
        OR v_role.rolsuper
        OR v_role.rolcreatedb
        OR v_role.rolcreaterole
        OR v_role.rolinherit
        OR v_role.rolreplication
        OR v_role.rolbypassrls
        OR v_role.rolconnlimit <> 10
    THEN
        RAISE EXCEPTION
            'Unsafe authentication role configuration';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_auth_members
        WHERE member = v_role.oid
           OR roleid = v_role.oid
    ) THEN
        RAISE EXCEPTION
            'Unexpected authentication role membership';
    END IF;

    IF pg_catalog.has_database_privilege(
        'gruman_auth_user',
        'gruman_ai',
        'CONNECT, CREATE, TEMPORARY'
    ) THEN
        RAISE EXCEPTION
            'Unexpected database access';
    END IF;

    IF pg_catalog.has_schema_privilege(
        'gruman_auth_user',
        'public',
        'USAGE, CREATE'
    )
    OR pg_catalog.has_schema_privilege(
        'gruman_auth_user',
        'gruman_security',
        'USAGE, CREATE'
    ) THEN
        RAISE EXCEPTION
            'Unexpected schema access';
    END IF;

    FOR v_table IN
        SELECT c.oid
        FROM pg_catalog.pg_class AS c
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = c.relnamespace
        WHERE n.nspname IN (
            'public',
            'gruman_security'
        )
          AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    LOOP

        IF pg_catalog.has_table_privilege(
            'gruman_auth_user',
            v_table.oid,
            'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
        )
        OR pg_catalog.has_any_column_privilege(
            'gruman_auth_user',
            v_table.oid,
            'SELECT, INSERT, UPDATE, REFERENCES'
        ) THEN
            RAISE EXCEPTION
                'Unexpected authentication table access';
        END IF;

    END LOOP;

    FOR v_function IN
        SELECT p.oid
        FROM pg_catalog.pg_proc AS p
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = p.pronamespace
        WHERE n.nspname IN (
            'public',
            'gruman_security'
        )
    LOOP

        IF pg_catalog.has_function_privilege(
            'gruman_auth_user',
            v_function.oid,
            'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'Unexpected authentication function access';
        END IF;

    END LOOP;

END;
$verification$;

COMMIT;
