using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AlarmJumpTargets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "alarm_target_kind",
                table: "scada_equipment_points",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true,
                comment: "警報跳到：page 為指定頁面、locate 為警報位置與攝影機畫面；空值為沿用設備");

            migrationBuilder.AddColumn<Guid>(
                name: "alarm_target_page_id",
                table: "scada_equipment_points",
                type: "uuid",
                nullable: true,
                comment: "警報跳到的頁面識別碼；頁面之後不再出現該設備時視為未設定");

            migrationBuilder.AddColumn<string>(
                name: "alarm_target_subsystem_id",
                table: "scada_equipment_points",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "警報跳到的子系統代碼；只有指定頁面時有值");

            migrationBuilder.AddColumn<string>(
                name: "alarm_target_kind",
                table: "scada_equipment",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true,
                comment: "警報跳到：page 為指定頁面、locate 為警報位置與攝影機畫面；空值為沿用所在頁面");

            migrationBuilder.AddColumn<Guid>(
                name: "alarm_target_page_id",
                table: "scada_equipment",
                type: "uuid",
                nullable: true,
                comment: "警報跳到的頁面識別碼；頁面之後不再出現該設備時視為未設定");

            migrationBuilder.AddColumn<string>(
                name: "alarm_target_subsystem_id",
                table: "scada_equipment",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "警報跳到的子系統代碼；只有指定頁面時有值");

            migrationBuilder.CreateTable(
                name: "scada_equipment_alarm_cameras",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    camera_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "圖控版面中的攝影機識別碼；攝影機刪除後忽略"),
                    included = table.Column<bool>(type: "boolean", nullable: false, comment: "true 為手動加入，false 為手動排除")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_alarm_cameras", x => new { x.equipment_id, x.camera_id });
                    table.ForeignKey(
                        name: "fk_equipment_alarm_cameras_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備的警報位置畫面攝影機手動調整（加入或排除自動判斷的結果）");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_points_alarm_target",
                table: "scada_equipment_points",
                sql: "(alarm_target_kind IS NULL OR alarm_target_kind IN ('page', 'locate')) AND (alarm_target_kind IS NOT DISTINCT FROM 'page') = (alarm_target_subsystem_id IS NOT NULL) AND (alarm_target_page_id IS NULL OR alarm_target_subsystem_id IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_alarm_target",
                table: "scada_equipment",
                sql: "(alarm_target_kind IS NULL OR alarm_target_kind IN ('page', 'locate')) AND (alarm_target_kind IS NOT DISTINCT FROM 'page') = (alarm_target_subsystem_id IS NOT NULL) AND (alarm_target_page_id IS NULL OR alarm_target_subsystem_id IS NOT NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_equipment_alarm_cameras");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_points_alarm_target",
                table: "scada_equipment_points");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_alarm_target",
                table: "scada_equipment");

            migrationBuilder.DropColumn(
                name: "alarm_target_kind",
                table: "scada_equipment_points");

            migrationBuilder.DropColumn(
                name: "alarm_target_page_id",
                table: "scada_equipment_points");

            migrationBuilder.DropColumn(
                name: "alarm_target_subsystem_id",
                table: "scada_equipment_points");

            migrationBuilder.DropColumn(
                name: "alarm_target_kind",
                table: "scada_equipment");

            migrationBuilder.DropColumn(
                name: "alarm_target_page_id",
                table: "scada_equipment");

            migrationBuilder.DropColumn(
                name: "alarm_target_subsystem_id",
                table: "scada_equipment");
        }
    }
}
