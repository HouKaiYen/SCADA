using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class SettingsChanges : Migration
    {
        // 採集、警報判斷與連動讀取的設定表；新增背景工作要讀的設定表時，另以遷移加上同樣的觸發程序
        private static readonly string[] SettingsTables =
        [
            "scada_points", "scada_devices", "scada_point_bindings", "scada_modbus_connections", "scada_modbus_devices",
            "scada_modbus_points", "scada_bacnet_devices", "scada_bacnet_points", "scada_point_decoding",
            "scada_point_decoding_sources", "scada_equipment", "scada_equipment_points", "scada_meter_sampling_defaults",
            "scada_reliability_bindings", "scada_alarm_rules", "scada_alarm_sources", "scada_alarm_groups",
            "scada_point_arming", "scada_automation_settings", "scada_virtual_buttons", "scada_virtual_button_states",
            "scada_control_groups", "scada_managed_schedules"
        ];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_settings_changes",
                columns: table => new
                {
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "變更種類：settings 設定、alarms 警報事件"),
                    transaction_id = table.Column<ulong>(type: "xid8", nullable: false, comment: "寫入的交易編號，同一筆交易只留一列"),
                    changed_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "clock_timestamp()", comment: "寫入時間，供清除舊記號")
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_settings_changes_pkey", x => new { x.kind, x.transaction_id });
                },
                comment: "設定與警報的變更記號，由觸發程序寫入；背景工作據此決定是否重讀");

            migrationBuilder.Sql("""
                CREATE FUNCTION scada_note_change() RETURNS trigger LANGUAGE plpgsql AS $change$
                BEGIN
                    INSERT INTO scada_settings_changes (kind, transaction_id) VALUES (TG_ARGV[0], pg_current_xact_id())
                    ON CONFLICT DO NOTHING;
                    RETURN NULL;
                END $change$;
                """);
            foreach (string table in SettingsTables)
            {
                migrationBuilder.Sql($"""
                    CREATE TRIGGER scada_note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON {table}
                    FOR EACH STATEMENT EXECUTE FUNCTION scada_note_change('settings');
                    """);
            }

            // 即時狀態與觸發時間由連動服務自己寫入，不算設定變更
            migrationBuilder.Sql("""
                CREATE TRIGGER scada_note_change AFTER INSERT OR DELETE OR TRUNCATE
                OR UPDATE OF "Enabled", "Name", "Revision", "RunVersion", "DefinitionJson", "PausedReason" ON scada_equipment_interlock_rules
                FOR EACH STATEMENT EXECUTE FUNCTION scada_note_change('settings');
                CREATE TRIGGER scada_note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON scada_alarm_events
                FOR EACH STATEMENT EXECUTE FUNCTION scada_note_change('alarms');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 連同各表的觸發程序一起移除
            migrationBuilder.Sql("DROP FUNCTION scada_note_change() CASCADE;");
            migrationBuilder.DropTable(
                name: "scada_settings_changes");
        }
    }
}
