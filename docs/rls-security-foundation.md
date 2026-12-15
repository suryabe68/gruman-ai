# GRUMAN AI - RLS Security Foundation

## Implementation status

Dormant RLS foundation installed locally.
Runtime authorization activation remains blocked.

## Security migrations

- 0002a_security_context.sql
- 0002b_workspace_rls.sql
- 0002c_tenant_read_rls.sql

## Database inventory

- Business tables: 55
- Constraints: 539
- Forced RLS tables: 47
- Read policies: 16
- RLS tables without policies: 31
- Runtime write policies: 0
- Private security schemas: 1

## Verified security controls

- Session identity resolution
- Workspace membership validation
- Cross-tenant workspace isolation
- Representative creative-table isolation
- Invalid, expired and revoked session rejection
- Suspended user rejection
- Runtime table and column privilege restrictions
- Database backup restoration
- Atomic migration rollback

## Mandatory activation gates

Before enabling runtime data access:

- Complete SQL source security audit
- Remaining 11 creative-table behavioural tests
- Session token logging and exposure protection
- Connection pool transaction isolation
- Concurrent session revocation verification
- Role-specific and column-level authorization
- Deleted and restricted asset visibility rules
- Membership roster privacy review
- Production authentication integration
- RLS query performance verification

## Safety restrictions

- Live AI generation remains blocked.
- Provider spending remains blocked.
- Voice verification remains blocked.
- Runtime table and column access remains disabled.
- Financial writes are not authorized.

## Recovery

Pre-migration backups and migration logs are stored
outside the repository in the local backup directory.

Database-level restore has been tested.
Full PostgreSQL cluster disaster recovery is pending.

Do not enable runtime permissions until the applicable
security activation gates have been satisfied.
