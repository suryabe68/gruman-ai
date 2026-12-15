BEGIN;

SET LOCAL search_path = pg_catalog, pg_temp;

DO $migration$
DECLARE
    target_table text;
    policy_count integer := 0;
BEGIN

    FOREACH target_table IN ARRAY ARRAY[
        'projects',
        'commercial_projects',
        'commercial_product_assets',
        'assets',
        'characters',
        'character_reference_assets',
        'creative_memories',
        'creative_plans',
        'project_scenes',
        'project_shots',
        'campaigns',
        'campaign_variants',
        'workflow_definitions',
        'workflow_versions'
    ]
    LOOP

        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n
                ON n.oid = c.relnamespace
            JOIN pg_catalog.pg_attribute a
                ON a.attrelid = c.oid
            WHERE n.nspname = 'public'
              AND c.relname = target_table
              AND c.relkind = 'r'
              AND c.relrowsecurity
              AND c.relforcerowsecurity
              AND a.attname = 'workspace_id'
              AND a.atttypid = 'uuid'::regtype
              AND a.attnotnull
              AND a.attnum > 0
              AND NOT a.attisdropped
        ) THEN
            RAISE EXCEPTION
                'Unsafe or missing tenant table: %',
                target_table;
        END IF;

        EXECUTE pg_catalog.format(
            'CREATE POLICY tenant_authenticated_read
             ON public.%I
             FOR SELECT
             TO gruman_app_user
             USING (
                 gruman_security.can_read_workspace(
                     workspace_id
                 )
             )',
            target_table
        );

        policy_count := policy_count + 1;

        RAISE NOTICE
            'Tenant read policy created: %',
            target_table;

    END LOOP;

    IF policy_count <> 14 THEN
        RAISE EXCEPTION 'Unexpected policy count';
    END IF;

    RAISE NOTICE
        'Tenant read policies created: %',
        policy_count;

END;
$migration$;

COMMIT;
