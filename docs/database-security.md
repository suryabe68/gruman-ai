# GRUMAN AI - Database Security

## Stage 9 / Phase 1 / Step 1.6

## Local infrastructure

- PostgreSQL 16
- Docker Compose
- Database: gruman_ai
- Host binding: 127.0.0.1:5432
- Persistent Docker volume
- SCRAM-SHA-256 authentication

## Database roles

| Role | Login | Connection limit |
| --- | --- | --- |
| gruman_security_admin | No | Default |
| gruman_app_user | Yes | 30 |
| gruman_worker_user | Yes | 15 |
| gruman_webhook_ingestor | Yes | 10 |

Runtime roles cannot create databases, roles,
schemas or temporary tables.

Runtime roles cannot bypass RLS or escalate
to administrative roles.

The security administrator is a NOLOGIN role
reserved for trusted database operations.

## Credential management

- Store runtime credentials in .env.local.
- Store local administrator credentials in .env.docker.local.
- Both files must remain Git ignored.
- Never commit actual passwords.
- Use .env.example for placeholders only.
- Generate unique passwords using openssl rand -hex 32.
- Configure passwords interactively using psql backslash-password.
- Enable runtime LOGIN only after authentication hardening.
- Rotate exposed credentials immediately.

## Fresh environment setup

1. Start PostgreSQL using Docker Compose.
2. Apply database/migrations/0000_roles_and_privileges.sql
   once as the local database administrator.
3. Configure unique runtime passwords with SCRAM-SHA-256.
4. Back up pg_hba.conf before changing authentication.
5. Replace active trust authentication rules with scram-sha-256.
6. Validate HBA rules and reload PostgreSQL configuration.
7. Verify administrator authentication.
8. Restrict PUBLIC CONNECT on postgres, template0 and template1
   for this dedicated local cluster.
9. Enable LOGIN for the three runtime roles.
10. Configure runtime database URLs in .env.local.
11. Verify authentication and restricted permissions.

Do not blindly rerun the initial role migration.
Review database ownership and existing roles first.

## Rollback and emergency recovery

- Disable runtime LOGIN to block new connections.
- Terminate existing runtime sessions if required.
- Rotate compromised credentials.
- Restore the HBA backup only if necessary and under
  controlled local administrator access.
- Validate and reload PostgreSQL after HBA recovery.
- Review ACL changes before restoring previous privileges.
- Never delete the persistent database volume.
- Never run docker compose down -v for routine recovery.

HBA backup location inside PostgreSQL container:
 /var/lib/postgresql/data/pg_hba.conf.backup

## Recorded verification results

- Runtime authentication: 3/3 passed.
- Invalid password rejection: 3/3 passed.
- Permission configuration: 21/21 passed.
- Restricted operations: 15/15 passed.
- Post-rotation authentication: 3/3 passed.
- Total recorded checks: 45/45 passed.
- Exposed application password rotation confirmed by owner.

## Pending implementation

- Complete application database schema.
- Table-level permissions.
- Row Level Security policies.
- Host-side database connection pools.
- Transaction isolation and tenant context.
- Production TLS and secret management.
- Automated migration and rollback tooling.
- Fresh-environment reproduction testing.

Local role security verification is not a
production security certification.
