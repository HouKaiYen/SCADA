using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <summary>
    /// 資料表、欄位、主鍵、索引與外鍵統一為小寫加底線。全部以改名完成，不重建資料表、索引或外鍵；
    /// 外鍵、檢查條件、索引篩選與觸發程序的欄位參照由 PostgreSQL 隨改名更新。
    /// </summary>
    public partial class UnifyDatabaseNames : Migration
    {
        private static readonly (string Original, string Renamed)[] Tables =
        [
            ("alarm_reactions", "scada_alarm_reactions"),
            ("alarm_reaction_revision", "scada_alarm_reaction_revision"),
            ("site_configuration", "scada_site_configuration"),
            ("site_internal_networks", "scada_site_internal_networks"),
            ("site_pages", "scada_site_pages"),
            ("site_plans", "scada_site_plans"),
            ("site_subsystems", "scada_site_subsystems"),
            ("site_subsystem_pages", "scada_site_subsystem_pages")
        ];

        private static readonly (string Table, string Original, string Renamed)[] Columns =
        [
            ("scada_audit_events", "Id", "id"),
            ("scada_audit_events", "Actor", "actor"),
            ("scada_audit_events", "OccurredAt", "occurred_at"),
            ("scada_audit_events", "Operation", "operation"),
            ("scada_audit_events", "SourceIp", "source_ip"),
            ("scada_audit_events", "StatusCode", "status_code"),
            ("scada_audit_events", "Summary", "summary"),
            ("scada_audit_events", "Target", "target"),
            ("scada_audit_events", "TargetName", "target_name"),
            ("scada_audit_events", "UserAgent", "user_agent"),
            ("scada_automation_settings", "Id", "id"),
            ("scada_automation_settings", "Paused", "paused"),
            ("scada_automation_settings", "UpdatedAt", "updated_at"),
            ("scada_automation_settings", "UpdatedBy", "updated_by"),
            ("scada_equipment_control_audit", "Id", "id"),
            ("scada_equipment_control_audit", "AcceptedAt", "accepted_at"),
            ("scada_equipment_control_audit", "Actor", "actor"),
            ("scada_equipment_control_audit", "Detail", "detail"),
            ("scada_equipment_control_audit", "ExecutedAt", "executed_at"),
            ("scada_equipment_control_audit", "Feedback", "feedback"),
            ("scada_equipment_control_audit", "ObservedValue", "observed_value"),
            ("scada_equipment_control_audit", "Outcome", "outcome"),
            ("scada_equipment_control_audit", "OverriddenById", "overridden_by_id"),
            ("scada_equipment_control_audit", "PointId", "point_id"),
            ("scada_equipment_control_audit", "Reason", "reason"),
            ("scada_equipment_control_audit", "ScheduleId", "schedule_id"),
            ("scada_equipment_control_audit", "Source", "source"),
            ("scada_equipment_control_audit", "SourceName", "source_name"),
            ("scada_equipment_control_audit", "TargetKind", "target_kind"),
            ("scada_equipment_control_audit", "Value", "value"),
            ("scada_equipment_interlock_rules", "Id", "id"),
            ("scada_equipment_interlock_rules", "DefinitionJson", "definition_json"),
            ("scada_equipment_interlock_rules", "DraftJson", "draft_json"),
            ("scada_equipment_interlock_rules", "Enabled", "enabled"),
            ("scada_equipment_interlock_rules", "LastTriggeredAt", "last_triggered_at"),
            ("scada_equipment_interlock_rules", "Name", "name"),
            ("scada_equipment_interlock_rules", "PausedReason", "paused_reason"),
            ("scada_equipment_interlock_rules", "Revision", "revision"),
            ("scada_equipment_interlock_rules", "RunVersion", "run_version"),
            ("scada_equipment_interlock_rules", "RuntimeStateJson", "runtime_state_json"),
            ("scada_equipment_schedule_runs", "ScheduleId", "schedule_id"),
            ("scada_equipment_schedule_runs", "PointId", "point_id"),
            ("scada_equipment_schedule_runs", "Kind", "kind"),
            ("scada_equipment_schedule_runs", "ScheduledAt", "scheduled_at"),
            ("scada_equipment_schedule_runs", "CommandId", "command_id"),
            ("scada_equipment_schedule_runs", "Outcome", "outcome"),
            ("scada_managed_schedules", "Id", "id"),
            ("scada_managed_schedules", "Draft", "draft"),
            ("scada_managed_schedules", "EffectiveAt", "effective_at"),
            ("scada_managed_schedules", "Enabled", "enabled"),
            ("scada_managed_schedules", "Published", "published"),
            ("scada_managed_schedules", "Revision", "revision")
        ];

        // 主鍵、替代鍵與外鍵。原名取自資料庫實際名稱，超過 63 字元者由 EF 截斷並以 ~ 結尾
        private static readonly (string Table, string Original, string Renamed)[] Constraints =
        [
            ("scada_roles", "PK_scada_roles", "pk_roles"),
            ("scada_bacnet_devices", "PK_scada_bacnet_devices", "pk_bacnet_devices"),
            ("scada_bacnet_points", "PK_scada_bacnet_points", "pk_bacnet_points"),
            ("scada_point_decoding", "PK_scada_point_decoding", "pk_point_decoding"),
            ("scada_modbus_connections", "PK_scada_modbus_connections", "pk_modbus_connections"),
            ("scada_modbus_devices", "PK_scada_modbus_devices", "pk_modbus_devices"),
            ("scada_modbus_points", "PK_scada_modbus_points", "pk_modbus_points"),
            ("scada_alarm_events", "PK_scada_alarm_events", "pk_alarm_events"),
            ("scada_alarm_rules", "PK_scada_alarm_rules", "pk_alarm_rules"),
            ("scada_alarm_sources", "PK_scada_alarm_sources", "pk_alarm_sources"),
            ("scada_audit_events", "PK_scada_audit_events", "pk_audit_events"),
            ("scada_equipment_control_audit", "PK_scada_equipment_control_audit", "pk_equipment_control_audit"),
            ("scada_automation_settings", "PK_scada_automation_settings", "pk_automation_settings"),
            ("scada_equipment_interlock_rules", "PK_scada_equipment_interlock_rules", "pk_equipment_interlock_rules"),
            ("scada_equipment_schedule_runs", "PK_scada_equipment_schedule_runs", "pk_equipment_schedule_runs"),
            ("scada_managed_schedules", "PK_scada_managed_schedules", "pk_managed_schedules"),
            ("scada_reliability_bindings", "PK_scada_reliability_bindings", "pk_reliability_bindings"),
            ("scada_modbus_connections", "AK_scada_modbus_connections_id_transport", "ak_modbus_connections_id_transport"),
            ("scada_accounts", "FK_scada_accounts_scada_roles_role", "fk_accounts_role"),
            ("scada_alarm_events", "FK_scada_alarm_events_scada_alarm_rules_rule_id", "fk_alarm_events_rule"),
            ("scada_alarm_sources", "FK_scada_alarm_sources_scada_alarm_rules_rule_id", "fk_alarm_sources_rule"),
            ("scada_alarm_sources", "FK_scada_alarm_sources_scada_points_point_id", "fk_alarm_sources_point"),
            ("scada_bacnet_devices", "FK_scada_bacnet_devices_scada_devices_device_id", "fk_bacnet_devices_device"),
            ("scada_bacnet_points", "FK_scada_bacnet_points_scada_points_point_id", "fk_bacnet_points_point"),
            ("scada_modbus_devices", "FK_scada_modbus_devices_scada_devices_device_id", "fk_modbus_devices_device"),
            ("scada_modbus_devices", "FK_scada_modbus_devices_scada_modbus_connections_connection_id~", "fk_modbus_devices_connection"),
            ("scada_modbus_points", "FK_scada_modbus_points_scada_points_point_id", "fk_modbus_points_point"),
            ("scada_point_decoding", "FK_scada_point_decoding_scada_points_point_id", "fk_point_decoding_point"),
            ("scada_role_equipment_exception_actions", "FK_scada_role_equipment_exception_actions_scada_role_equipment~", "fk_role_equipment_exception_actions_exception"),
            ("scada_role_equipment_exceptions", "FK_scada_role_equipment_exceptions_scada_equipment_equipment_id", "fk_role_equipment_exceptions_equipment"),
            ("scada_role_equipment_exceptions", "FK_scada_role_equipment_exceptions_scada_roles_role_id", "fk_role_equipment_exceptions_role"),
            ("scada_role_subsystem_grants", "FK_scada_role_subsystem_grants_scada_roles_role_id", "fk_role_subsystem_grants_role"),
            ("scada_role_switches", "FK_scada_role_switches_scada_roles_role_id", "fk_role_switches_role")
        ];

        private static readonly (string Original, string Renamed)[] Indexes =
        [
            ("IX_scada_accounts_role", "ix_accounts_role"),
            ("IX_scada_alarm_events_equipment_id", "ix_alarm_events_equipment"),
            ("IX_scada_alarm_events_page_id", "ix_alarm_events_page"),
            ("IX_scada_alarm_events_raised_at_id", "ix_alarm_events_raised_at"),
            ("IX_scada_alarm_events_rule_id", "ux_alarm_events_active_rule"),
            ("IX_scada_alarm_sources_point_id", "ix_alarm_sources_point"),
            ("IX_scada_audit_events_OccurredAt", "ix_audit_events_occurred_at"),
            ("IX_scada_equipment_control_audit_AcceptedAt_Id", "ix_equipment_control_audit_accepted_at"),
            ("IX_scada_equipment_control_audit_OverriddenById", "ix_equipment_control_audit_overridden_by"),
            ("IX_scada_equipment_control_audit_PointId_TargetKind_AcceptedAt", "ix_equipment_control_audit_target"),
            ("IX_scada_equipment_control_audit_ScheduleId", "ix_equipment_control_audit_schedule"),
            ("IX_scada_modbus_connections_serial_port", "ux_modbus_connections_serial_port"),
            ("IX_scada_modbus_devices_connection_id_unit_id", "ux_modbus_devices_connection_unit"),
            ("IX_scada_points_device_id", "ix_points_device")
        ];

        // 版本範圍內改名的資料表與欄位（原名,新名）。遷移寫成後不可隨程式改變，匯入舊專案檔的對照另在 ConfigVersions 模組
        private const string RenamedTables = """
            ('alarm_reactions', 'scada_alarm_reactions'),
            ('alarm_reaction_revision', 'scada_alarm_reaction_revision'),
            ('site_configuration', 'scada_site_configuration'),
            ('site_internal_networks', 'scada_site_internal_networks'),
            ('site_pages', 'scada_site_pages'),
            ('site_subsystems', 'scada_site_subsystems'),
            ('site_subsystem_pages', 'scada_site_subsystem_pages')
            """;

        private const string RenamedColumns = """
            ('scada_automation_settings', 'Id', 'id'),
            ('scada_automation_settings', 'Paused', 'paused'),
            ('scada_automation_settings', 'UpdatedAt', 'updated_at'),
            ('scada_automation_settings', 'UpdatedBy', 'updated_by'),
            ('scada_equipment_interlock_rules', 'Id', 'id'),
            ('scada_equipment_interlock_rules', 'DefinitionJson', 'definition_json'),
            ('scada_equipment_interlock_rules', 'DraftJson', 'draft_json'),
            ('scada_equipment_interlock_rules', 'Enabled', 'enabled'),
            ('scada_equipment_interlock_rules', 'LastTriggeredAt', 'last_triggered_at'),
            ('scada_equipment_interlock_rules', 'Name', 'name'),
            ('scada_equipment_interlock_rules', 'PausedReason', 'paused_reason'),
            ('scada_equipment_interlock_rules', 'Revision', 'revision'),
            ('scada_equipment_interlock_rules', 'RunVersion', 'run_version'),
            ('scada_equipment_interlock_rules', 'RuntimeStateJson', 'runtime_state_json'),
            ('scada_managed_schedules', 'Id', 'id'),
            ('scada_managed_schedules', 'Draft', 'draft'),
            ('scada_managed_schedules', 'EffectiveAt', 'effective_at'),
            ('scada_managed_schedules', 'Enabled', 'enabled'),
            ('scada_managed_schedules', 'Published', 'published'),
            ('scada_managed_schedules', 'Revision', 'revision')
            """;

        /// <summary>
        /// 轉換存檔內容的資料表鍵與資料列最上層欄位鍵，不進入 JSON 欄位內部。欄位對照以改名後的資料表名稱為準
        /// （欄位改名的資料表本身沒有改名）。reverse 為 true 時還原成原名。
        /// </summary>
        private static string ConvertSavedVersions(bool reverse)
        {
            string from = reverse ? "renamed" : "original";
            string to = reverse ? "original" : "renamed";
            return $"""
                WITH tables (original, renamed) AS (VALUES {RenamedTables}),
                columns (table_name, original, renamed) AS (VALUES {RenamedColumns})
                UPDATE scada_config_versions AS version SET content = (
                    SELECT coalesce(jsonb_object_agg(coalesce(tables.{to}, entry.key),
                        CASE WHEN EXISTS (SELECT 1 FROM columns WHERE columns.table_name = entry.key) THEN (
                            SELECT coalesce(jsonb_agg((
                                SELECT coalesce(jsonb_object_agg(coalesce(columns.{to}, field.key), field.value), jsonb_build_object())
                                FROM jsonb_each(item.value) AS field
                                LEFT JOIN columns ON columns.table_name = entry.key AND columns.{from} = field.key
                            ) ORDER BY item.position), jsonb_build_array())
                            FROM jsonb_array_elements(entry.value) WITH ORDINALITY AS item (value, position))
                        ELSE entry.value END), jsonb_build_object())
                    FROM jsonb_each(version.content) AS entry
                    LEFT JOIN tables ON tables.{from} = entry.key)
                WHERE version.content IS NOT NULL
                """;
        }

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach ((string original, string renamed) in Tables)
            {
                migrationBuilder.RenameTable(name: original, newName: renamed);
            }

            foreach ((string table, string original, string renamed) in Columns)
            {
                migrationBuilder.RenameColumn(name: original, table: table, newName: renamed);
            }

            foreach ((string table, string original, string renamed) in Constraints)
            {
                RenameConstraint(migrationBuilder, table, original, renamed);
            }

            foreach ((string original, string renamed) in Indexes)
            {
                RenameIndex(migrationBuilder, original, renamed);
            }

            RenameNotNullConstraints(migrationBuilder, Tables.Select(item => item.Renamed),
                Columns.Select(item => $"{item.Table}.{item.Renamed}"));

            // 既有設定存檔以資料表與欄位名稱為鍵，與改名在同一筆交易轉換
            migrationBuilder.Sql(ConvertSavedVersions(reverse: false));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(ConvertSavedVersions(reverse: true));

            foreach ((string original, string renamed) in Indexes)
            {
                RenameIndex(migrationBuilder, renamed, original);
            }

            foreach ((string table, string original, string renamed) in Constraints)
            {
                RenameConstraint(migrationBuilder, table, renamed, original);
            }

            foreach ((string table, string original, string renamed) in Columns)
            {
                migrationBuilder.RenameColumn(name: renamed, table: table, newName: original);
            }

            foreach ((string original, string renamed) in Tables)
            {
                migrationBuilder.RenameTable(name: renamed, newName: original);
            }

            RenameNotNullConstraints(migrationBuilder, Tables.Select(item => item.Original),
                Columns.Select(item => $"{item.Table}.{item.Original}"));
        }

        /// <summary>
        /// PostgreSQL 18 起非空條件以「資料表_欄位_not_null」命名，改名時不會跟著改；把指定資料表與欄位
        /// （資料表.欄位，皆為目前名稱）的條件改成目前名稱。超過 63 字元時截斷；較舊版本沒有這類條件，不做任何事。
        /// </summary>
        private static void RenameNotNullConstraints(MigrationBuilder migrationBuilder, IEnumerable<string> tables,
            IEnumerable<string> columns) =>
            migrationBuilder.Sql($"""
                DO $$
                DECLARE item record;
                BEGIN
                    FOR item IN
                        SELECT relation.relname, entry.conname,
                            left(relation.relname || '_' || attribute.attname || '_not_null', 63) AS expected
                        FROM pg_constraint AS entry
                        JOIN pg_class AS relation ON relation.oid = entry.conrelid
                        JOIN pg_attribute AS attribute ON attribute.attrelid = relation.oid AND attribute.attnum = entry.conkey[1]
                        WHERE entry.contype = 'n' AND relation.relnamespace = quote_ident(current_schema())::regnamespace
                            AND (relation.relname = ANY (ARRAY[{Literals(tables)}])
                                OR relation.relname || '.' || attribute.attname = ANY (ARRAY[{Literals(columns)}]))
                    LOOP
                        IF item.conname <> item.expected THEN
                            EXECUTE format('ALTER TABLE %I RENAME CONSTRAINT %I TO %I', item.relname, item.conname, item.expected);
                        END IF;
                    END LOOP;
                END $$
                """);

        private static string Literals(IEnumerable<string> values) =>
            string.Join(',', values.Select(value => $"'{value}'"));

        private static void RenameConstraint(MigrationBuilder migrationBuilder, string table, string from, string to) =>
            migrationBuilder.Sql($"""ALTER TABLE {table} RENAME CONSTRAINT "{from}" TO "{to}";""");

        private static void RenameIndex(MigrationBuilder migrationBuilder, string from, string to) =>
            migrationBuilder.Sql($"""ALTER INDEX "{from}" RENAME TO "{to}";""");
    }
}
