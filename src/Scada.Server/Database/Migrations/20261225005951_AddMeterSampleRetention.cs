using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddMeterSampleRetention : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_points_history",
                table: "scada_equipment_points");

            migrationBuilder.AddColumn<bool>(
                name: "current_only",
                table: "scada_point_samples",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "僅供目前值：水電表未達儲存週期或變化門檻的讀值，下一筆寫入時刪除");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_points_history",
                table: "scada_equipment_points",
                sql: "history_period_sec > 0 AND history_change_by >= 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_points_history",
                table: "scada_equipment_points");

            migrationBuilder.DropColumn(
                name: "current_only",
                table: "scada_point_samples");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_points_history",
                table: "scada_equipment_points",
                sql: "history_period_sec > 0 AND history_change_by > 0");
        }
    }
}
