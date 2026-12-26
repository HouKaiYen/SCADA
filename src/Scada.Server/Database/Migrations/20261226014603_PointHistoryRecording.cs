using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointHistoryRecording : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<int>(
                name: "history_period_sec",
                table: "scada_equipment_points",
                type: "integer",
                nullable: true,
                comment: "歷史固定儲存週期（秒）；空值：水電表沿用案場預設，其他數值點位不依週期記錄",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "歷史固定儲存週期（秒）；空值沿用案場預設");

            migrationBuilder.AlterColumn<double>(
                name: "history_change_by",
                table: "scada_equipment_points",
                type: "double precision",
                nullable: true,
                comment: "數值變化超過此值就儲存。水電表：空值沿用案場預設、0 不依變化；其他數值點位：空值不依變化、0 有變動就儲存",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true,
                oldComment: "數值變化超過此值就立即儲存；空值沿用案場預設");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<int>(
                name: "history_period_sec",
                table: "scada_equipment_points",
                type: "integer",
                nullable: true,
                comment: "歷史固定儲存週期（秒）；空值沿用案場預設",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "歷史固定儲存週期（秒）；空值：水電表沿用案場預設，其他數值點位不依週期記錄");

            migrationBuilder.AlterColumn<double>(
                name: "history_change_by",
                table: "scada_equipment_points",
                type: "double precision",
                nullable: true,
                comment: "數值變化超過此值就立即儲存；空值沿用案場預設",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true,
                oldComment: "數值變化超過此值就儲存。水電表：空值沿用案場預設、0 不依變化；其他數值點位：空值不依變化、0 有變動就儲存");
        }
    }
}
