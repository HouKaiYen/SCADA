using Scada.Server.Modules.Accounts;

namespace Scada.Server.Database.Migrations;

internal static class LegacyBaseline
{
    public const string Prepare = """
        SELECT set_config('scada.baseline_target', current_schema(), true);
        SELECT set_config('scada.baseline_search_path', current_setting('search_path'), true);
        CREATE SCHEMA scada_ef_baseline;
        SET LOCAL search_path = scada_ef_baseline, pg_catalog;
        """;

    public static string Complete() => $$"""
        DO $baseline$
        DECLARE
            target_schema text := current_setting('scada.baseline_target');
            baseline_tables text[] := ARRAY[
                'scada_accounts', 'scada_device_categories', 'scada_devices',
                'scada_offline_license', 'scada_point_bindings', 'scada_points'
            ];
            table_name text;
            expected oid;
            existing oid;
            installed boolean;
            versions integer[];
        BEGIN
            installed := to_regclass(format('%I.scada_schema_migrations', target_schema)) IS NOT NULL;

            IF installed THEN
                EXECUTE format('LOCK TABLE %I.scada_schema_migrations IN ACCESS EXCLUSIVE MODE', target_schema);
                EXECUTE format('SELECT array_agg(version ORDER BY version) FROM %I.scada_schema_migrations', target_schema)
                    INTO versions;
                IF versions IS DISTINCT FROM ARRAY[1, 2, 3, 4, 5] THEN
                    RAISE EXCEPTION 'SCADA baseline: expected legacy migration versions 1 through 5';
                END IF;
            END IF;

            FOREACH table_name IN ARRAY baseline_tables LOOP
                existing := to_regclass(format('%I.%I', target_schema, table_name));
                IF installed AND existing IS NULL THEN
                    RAISE EXCEPTION 'SCADA baseline: missing legacy table %', table_name;
                ELSIF NOT installed AND existing IS NOT NULL THEN
                    RAISE EXCEPTION 'SCADA baseline: table % exists without legacy migration history', table_name;
                END IF;

                IF installed THEN
                    EXECUTE format('LOCK TABLE %I.%I IN ACCESS EXCLUSIVE MODE', target_schema, table_name);
                    expected := to_regclass(format('scada_ef_baseline.%I', table_name));
                    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = existing AND relkind = 'r' AND relpersistence = 'p')
                        OR EXISTS (
                            WITH columns AS (
                                SELECT a.attrelid AS relation, a.attname AS name,
                                       jsonb_build_array(a.atttypid, a.atttypmod, a.attnotnull, a.attidentity,
                                           a.attgenerated, a.attcollation, pg_get_expr(d.adbin, d.adrelid)) AS definition
                                FROM pg_attribute a
                                LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                                WHERE a.attrelid IN (existing, expected) AND a.attnum > 0 AND NOT a.attisdropped
                            ),
                            constraints AS (
                                SELECT c.conrelid AS relation, c.conname AS name,
                                       jsonb_build_array(c.convalidated, c.condeferrable, c.condeferred,
                                           replace(pg_get_constraintdef(c.oid), quote_ident(target_schema) || '.', ''),
                                           CASE WHEN c.confrelid <> 0 THEN n.nspname = CASE
                                               WHEN c.conrelid = expected THEN 'scada_ef_baseline' ELSE target_schema END
                                           END) AS definition
                                FROM pg_constraint c
                                LEFT JOIN pg_class r ON r.oid = c.confrelid
                                LEFT JOIN pg_namespace n ON n.oid = r.relnamespace
                                WHERE c.conrelid IN (existing, expected)
                            ),
                            shape AS (
                                SELECT 'column' AS kind, * FROM columns
                                UNION ALL
                                SELECT 'constraint', * FROM constraints
                            )
                            SELECT 1 FROM (SELECT * FROM shape WHERE relation = existing) actual
                            FULL JOIN (SELECT * FROM shape WHERE relation = expected) baseline USING (kind, name)
                            WHERE actual.definition IS DISTINCT FROM baseline.definition
                        )
                    THEN
                        RAISE EXCEPTION 'SCADA baseline: legacy table % differs from the expected structure', table_name;
                    END IF;
                END IF;
            END LOOP;

            IF NOT installed THEN
                INSERT INTO scada_ef_baseline.scada_device_categories (code, name) VALUES
                    ('ventilation', '送排風'), ('water', '給排水'), ('security', '安全'),
                    ('power', '電力'), ('fire', '消防'), ('lighting', '照明'),
                    ('intercom', '對講機'), ('parking', '停管'), ('elevator', '電梯'),
                    ('surveillance', '監視'), ('hvac', '空調'), ('access-control', '門禁');
                INSERT INTO scada_ef_baseline.scada_accounts (username, password_hash, role, password_change_required)
                VALUES ('admin', '{{AccountService.HashInitialPassword()}}', 'administrator', true);
                FOREACH table_name IN ARRAY baseline_tables LOOP
                    EXECUTE format('ALTER TABLE scada_ef_baseline.%I SET SCHEMA %I', table_name, target_schema);
                END LOOP;
            END IF;
        END
        $baseline$;
        DROP SCHEMA scada_ef_baseline CASCADE;
        SELECT set_config('search_path', current_setting('scada.baseline_search_path'), true);
        """;
}
