using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AutomationRuleDrafts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: true,
                comment: "已發布的規則內容（節點圖；舊版為條件與動作），未發布為空",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "規則內容（節點圖；舊版為條件與動作）");

            migrationBuilder.AddColumn<string>(
                name: "DraftJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: true,
                comment: "草稿（名稱與節點圖）");

            migrationBuilder.AddColumn<int>(
                name: "RunVersion",
                table: "scada_equipment_interlock_rules",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                comment: "執行版本，發布、啟用與停用時遞增");

            migrationBuilder.CreateTable(
                name: "scada_automation_settings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false, comment: "固定為 1"),
                    Paused = table.Column<bool>(type: "boolean", nullable: false, comment: "連動總開關是否暫停全部規則"),
                    UpdatedBy = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true, comment: "最後切換的帳號"),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true, comment: "最後切換時間")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_automation_settings", x => x.Id);
                    table.CheckConstraint("ck_automation_settings_single", "\"Id\" = 1");
                },
                comment: "全案場連動設定（單一列）");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_automation_settings");

            migrationBuilder.DropColumn(
                name: "DraftJson",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.DropColumn(
                name: "RunVersion",
                table: "scada_equipment_interlock_rules");

            migrationBuilder.AlterColumn<string>(
                name: "DefinitionJson",
                table: "scada_equipment_interlock_rules",
                type: "jsonb",
                nullable: false,
                defaultValue: "",
                comment: "規則內容（節點圖；舊版為條件與動作）",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldNullable: true,
                oldComment: "已發布的規則內容（節點圖；舊版為條件與動作），未發布為空");
        }
    }
}
