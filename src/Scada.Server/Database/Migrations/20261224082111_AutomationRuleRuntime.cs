using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AutomationRuleRuntime : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "WasTrue",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: false,
                comment: "規則內容（節點圖；舊版為條件與動作）",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "規則內容（條件與動作）");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "LastTriggeredAt",
                table: "scada_equipment_interlock_rules",
                type: "timestamp with time zone",
                nullable: true,
                comment: "最後一次執行動作的時間");

            migrationBuilder.AddColumn<string>(
                name: "Name",
                table: "scada_equipment_interlock_rules",
                type: "character varying(80)",
                maxLength: 80,
                nullable: false,
                defaultValue: "",
                comment: "規則名稱");

            // 既有規則沒有名稱，沿用控制紀錄原本顯示的文字
            migrationBuilder.Sql("""UPDATE scada_equipment_interlock_rules SET "Name" = '連動 ' || left("Id"::text, 8)""");

            migrationBuilder.AddColumn<string>(
                name: "RuntimeStateJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: true,
                comment: "執行中的即時狀態（各節點結果、計時剩餘秒數與未執行原因）；伺服器啟動時清空");

            migrationBuilder.AddColumn<Guid>(
                name: "automation_rule_id",
                table: "scada_alarm_rules",
                type: "uuid",
                nullable: true,
                comment: "連動產生警報時的連動規則識別碼；一般警報規則為空");

            migrationBuilder.AddColumn<string>(
                name: "automation_rule",
                table: "scada_alarm_events",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true,
                comment: "由連動觸發時的規則名稱快照；一般警報為空");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LastTriggeredAt",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.DropColumn(
                name: "Name",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.DropColumn(
                name: "RuntimeStateJson",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.DropColumn(
                name: "automation_rule_id",
                table: "scada_alarm_rules");

            migrationBuilder.DropColumn(
                name: "automation_rule",
                table: "scada_alarm_events");

            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: false,
                comment: "規則內容（條件與動作）",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "規則內容（節點圖；舊版為條件與動作）");

            migrationBuilder.AddColumn<bool>(
                name: "WasTrue",
                table: "scada_equipment_interlock_rules",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "上次判斷時條件是否成立（用於只在成立瞬間觸發）");
        }
    }
}
