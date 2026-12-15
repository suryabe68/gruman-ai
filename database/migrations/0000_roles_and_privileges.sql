-- GRUMAN AI
-- Migration: 0000_roles_and_privileges
-- PostgreSQL 16+
-- Purpose: Establish restricted database security roles.

BEGIN;

-- 1. Trusted security function owner
CREATE ROLE gruman_security_admin
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    BYPASSRLS;

-- 2. Application runtime role
CREATE ROLE gruman_app_user
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS
    CONNECTION LIMIT 30;

-- 3. Background worker role
CREATE ROLE gruman_worker_user
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS
    CONNECTION LIMIT 15;

-- 4. Webhook ingestion role
CREATE ROLE gruman_webhook_ingestor
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS
    CONNECTION LIMIT 10;

-- 5. Remove default public database access
REVOKE ALL PRIVILEGES
ON DATABASE gruman_ai
FROM PUBLIC;

-- 6. Remove default public schema access
REVOKE ALL PRIVILEGES
ON SCHEMA public
FROM PUBLIC;

-- 7. Allow restricted runtime connections
GRANT CONNECT ON DATABASE gruman_ai
TO gruman_app_user,
   gruman_worker_user,
   gruman_webhook_ingestor;

-- 8. Allow schema usage without object creation
GRANT USAGE ON SCHEMA public
TO gruman_security_admin,
   gruman_app_user,
   gruman_worker_user,
   gruman_webhook_ingestor;

-- 9. Disable default public execution of future functions
ALTER DEFAULT PRIVILEGES
FOR ROLE gruman_local_admin
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES
FOR ROLE gruman_security_admin
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- 10. Restrict default access to future tables
ALTER DEFAULT PRIVILEGES
FOR ROLE gruman_local_admin
REVOKE ALL ON TABLES FROM PUBLIC;

-- 11. Restrict default access to future sequences
ALTER DEFAULT PRIVILEGES
FOR ROLE gruman_local_admin
REVOKE ALL ON SEQUENCES FROM PUBLIC;

COMMIT;