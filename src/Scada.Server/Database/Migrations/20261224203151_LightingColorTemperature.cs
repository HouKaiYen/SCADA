using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class LightingColorTemperature : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterTable(
                name: "scada_equipment_lighting",
                comment: "照明設備的功能格綁定（開關控制、調光與色溫）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位",
                oldComment: "照明設備的功能格綁定（開關控制與調光）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位");

            migrationBuilder.AddColumn<double>(
                name: "color_temp_kelvin_max",
                table: "scada_equipment_lighting",
                type: "double precision",
                nullable: true,
                comment: "最大寫入值對應的色溫（K）；按鍵色溫為空");

            migrationBuilder.AddColumn<double>(
                name: "color_temp_kelvin_min",
                table: "scada_equipment_lighting",
                type: "double precision",
                nullable: true,
                comment: "最小寫入值對應的色溫（K）；按鍵色溫為空");

            migrationBuilder.AddColumn<double>(
                name: "color_temp_max",
                table: "scada_equipment_lighting",
                type: "double precision",
                nullable: true,
                comment: "無段色溫的最大寫入值；須大於最小寫入值，按鍵色溫為空");

            migrationBuilder.AddColumn<double>(
                name: "color_temp_min",
                table: "scada_equipment_lighting",
                type: "double precision",
                nullable: true,
                comment: "無段色溫的最小寫入值；按鍵色溫為空");

            migrationBuilder.AddColumn<string>(
                name: "color_temp_mode",
                table: "scada_equipment_lighting",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true,
                comment: "色溫方式：stepless 無段（滑桿）、steps 按鍵（檔位）；空值為沒有色溫");

            migrationBuilder.AddColumn<Guid>(
                name: "color_temp_point_id",
                table: "scada_equipment_lighting",
                type: "uuid",
                nullable: true,
                comment: "色溫點位：可控制的點位；須為同設備的點位且不與開關、調光相同，空值為尚未綁定位址");

            migrationBuilder.AlterColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停");

            migrationBuilder.CreateTable(
                name: "scada_equipment_color_temp_steps",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    step_order = table.Column<int>(type: "integer", nullable: false, comment: "檔位的顯示順序，由左到右，0 起算"),
                    name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false, comment: "檔位名稱，顯示在按鈕上；空白時顯示色溫"),
                    value = table.Column<double>(type: "double precision", nullable: false, comment: "按下此檔位時寫入色溫點位的值；同設備內不可重複"),
                    kelvin = table.Column<double>(type: "double precision", nullable: false, comment: "此檔位的色溫（K）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_color_temp_steps", x => new { x.equipment_id, x.step_order });
                    table.CheckConstraint("ck_equipment_color_temp_steps_kelvin", "kelvin > 0");
                    table.CheckConstraint("ck_equipment_color_temp_steps_order", "step_order >= 0");
                    table.ForeignKey(
                        name: "fk_equipment_color_temp_steps_lighting",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment_lighting",
                        principalColumn: "equipment_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "按鍵色溫的檔位；每個檔位有名稱、按下時寫入的值與對應的色溫");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_lighting_color_temp_mode",
                table: "scada_equipment_lighting",
                sql: "color_temp_mode IN ('stepless', 'steps')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_lighting_color_temp_range",
                table: "scada_equipment_lighting",
                sql: "color_temp_mode IS DISTINCT FROM 'stepless' OR (color_temp_min IS NOT NULL AND color_temp_max IS NOT NULL AND color_temp_min < color_temp_max AND color_temp_kelvin_min IS NOT NULL AND color_temp_kelvin_max IS NOT NULL AND color_temp_kelvin_min > 0 AND color_temp_kelvin_max > 0)");

            migrationBuilder.CreateIndex(
                name: "ux_equipment_color_temp_steps_value",
                table: "scada_equipment_color_temp_steps",
                columns: new[] { "equipment_id", "value" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "fk_equipment_lighting_color_temp",
                table: "scada_equipment_lighting",
                columns: new[] { "equipment_id", "color_temp_point_id" },
                principalTable: "scada_equipment_points",
                principalColumns: new[] { "equipment_id", "point_id" });

            // EF Core 無法描述的約束：刪除點位時只清空色溫點位欄位（保留 equipment_id），需 PostgreSQL 15 以上的 SET NULL (欄位)
            migrationBuilder.Sql("""
                ALTER TABLE scada_equipment_lighting DROP CONSTRAINT fk_equipment_lighting_color_temp,
                    ADD CONSTRAINT fk_equipment_lighting_color_temp FOREIGN KEY (equipment_id, color_temp_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (color_temp_point_id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_equipment_lighting_color_temp",
                table: "scada_equipment_lighting");

            migrationBuilder.DropTable(
                name: "scada_equipment_color_temp_steps");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_lighting_color_temp_mode",
                table: "scada_equipment_lighting");

            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_lighting_color_temp_range",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_kelvin_max",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_kelvin_min",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_max",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_min",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_mode",
                table: "scada_equipment_lighting");

            migrationBuilder.DropColumn(
                name: "color_temp_point_id",
                table: "scada_equipment_lighting");

            migrationBuilder.AlterTable(
                name: "scada_equipment_lighting",
                comment: "照明設備的功能格綁定（開關控制與調光）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位",
                oldComment: "照明設備的功能格綁定（開關控制、調光與色溫）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位");

            migrationBuilder.AlterColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍");
        }
    }
}
