using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmHistorySnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_scada_alarm_events_scada_alarm_rules_rule_id",
                table: "scada_alarm_events");

            migrationBuilder.DropForeignKey(
                name: "FK_scada_alarm_sources_scada_alarm_rules_rule_id",
                table: "scada_alarm_sources");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: true,
                comment: "警報規則識別碼；規則移除後為空",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "警報規則識別碼");

            migrationBuilder.AddColumn<string>(
                name: "rule_category",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                comment: "規則分類快照：發生當下的分類（子系統），沒有子系統快照時據以過濾查看權限");

            migrationBuilder.AddColumn<string>(
                name: "rule_name",
                table: "scada_alarm_events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: true,
                comment: "規則名稱快照：發生當下的規則名稱");

            migrationBuilder.AddColumn<string>(
                name: "rule_page_path",
                table: "scada_alarm_events",
                type: "character varying(256)",
                maxLength: 256,
                nullable: true,
                comment: "連結畫面快照：發生當下規則連結的圖控或攝影機事件路徑，未設定為空");

            // 規則可被刪除前，事件先保存名稱、類別、連結畫面與舊事件缺少的優先級
            migrationBuilder.Sql("""
                UPDATE scada_alarm_events AS e
                SET rule_name = r.name, rule_category = r.category, rule_page_path = r.page_path,
                    priority = COALESCE(e.priority, r.priority)
                FROM scada_alarm_rules AS r
                WHERE r.id = e.rule_id;
                """);

            migrationBuilder.AlterColumn<string>(
                name: "rule_category",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: false,
                comment: "規則分類快照：發生當下的分類（子系統），沒有子系統快照時據以過濾查看權限",
                oldClrType: typeof(string),
                oldType: "character varying(80)",
                oldMaxLength: 80,
                oldNullable: true,
                oldComment: "規則分類快照：發生當下的分類（子系統），沒有子系統快照時據以過濾查看權限");

            migrationBuilder.AlterColumn<string>(
                name: "rule_name",
                table: "scada_alarm_events",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                comment: "規則名稱快照：發生當下的規則名稱",
                oldClrType: typeof(string),
                oldType: "character varying(160)",
                oldMaxLength: 160,
                oldNullable: true,
                oldComment: "規則名稱快照：發生當下的規則名稱");

            migrationBuilder.CreateIndex(
                name: "IX_scada_points_device_id",
                table: "scada_points",
                column: "device_id");

            migrationBuilder.CreateIndex(
                name: "IX_scada_alarm_sources_point_id",
                table: "scada_alarm_sources",
                column: "point_id");

            migrationBuilder.CreateIndex(
                name: "ix_scada_alarm_events_rule_id",
                table: "scada_alarm_events",
                column: "rule_id");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_alarm_events_scada_alarm_rules_rule_id",
                table: "scada_alarm_events",
                column: "rule_id",
                principalTable: "scada_alarm_rules",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            // 移除已失效的規則：連動規則已不存在者，以及舊版只為歷史保留者
            // （非點位警報、非連動、不是有圖示的群組、沒有任何來源且有事件）。發生中的事件記錄復歸，事件保留。
            migrationBuilder.Sql("""
                CREATE TEMPORARY TABLE dead_alarm_rules AS
                SELECT r.id FROM scada_alarm_rules AS r
                WHERE (r.automation_rule_id IS NOT NULL AND NOT EXISTS (
                        SELECT 1 FROM scada_equipment_interlock_rules AS i WHERE i."Id" = r.automation_rule_id))
                   OR (r.automation_rule_id IS NULL AND r.origin_point_id IS NULL AND r.icon IS NULL
                       AND NOT EXISTS (SELECT 1 FROM scada_alarm_sources AS s WHERE s.rule_id = r.id)
                       AND EXISTS (SELECT 1 FROM scada_alarm_events AS e WHERE e.rule_id = r.id));

                UPDATE scada_alarm_events SET recovered_at = GREATEST(now(), raised_at)
                WHERE recovered_at IS NULL AND rule_id IN (SELECT id FROM dead_alarm_rules);

                DELETE FROM scada_alarm_rules WHERE id IN (SELECT id FROM dead_alarm_rules);

                DROP TABLE dead_alarm_rules;
                """);

            migrationBuilder.AddForeignKey(
                name: "fk_alarm_rules_automation_rule",
                table: "scada_alarm_rules",
                column: "automation_rule_id",
                principalTable: "scada_equipment_interlock_rules",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_scada_alarm_sources_scada_alarm_rules_rule_id",
                table: "scada_alarm_sources",
                column: "rule_id",
                principalTable: "scada_alarm_rules",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_scada_alarm_events_scada_alarm_rules_rule_id",
                table: "scada_alarm_events");

            migrationBuilder.DropForeignKey(
                name: "fk_alarm_rules_automation_rule",
                table: "scada_alarm_rules");

            migrationBuilder.DropForeignKey(
                name: "FK_scada_alarm_sources_scada_alarm_rules_rule_id",
                table: "scada_alarm_sources");

            migrationBuilder.DropIndex(
                name: "IX_scada_points_device_id",
                table: "scada_points");

            migrationBuilder.DropIndex(
                name: "IX_scada_alarm_sources_point_id",
                table: "scada_alarm_sources");

            migrationBuilder.DropIndex(
                name: "ix_scada_alarm_events_rule_id",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "rule_page_path",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "rule_category",
                table: "scada_alarm_events");

            migrationBuilder.DropColumn(
                name: "rule_name",
                table: "scada_alarm_events");

            migrationBuilder.AlterColumn<Guid>(
                name: "rule_id",
                table: "scada_alarm_events",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                comment: "警報規則識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "警報規則識別碼；規則移除後為空");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_alarm_events_scada_alarm_rules_rule_id",
                table: "scada_alarm_events",
                column: "rule_id",
                principalTable: "scada_alarm_rules",
                principalColumn: "id");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_alarm_sources_scada_alarm_rules_rule_id",
                table: "scada_alarm_sources",
                column: "rule_id",
                principalTable: "scada_alarm_rules",
                principalColumn: "id");
        }
    }
}
