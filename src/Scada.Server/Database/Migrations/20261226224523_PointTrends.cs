using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointTrends : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_point_hours",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "點位識別碼"),
                    hour_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "整點起始時間"),
                    minimum = table.Column<double>(type: "double precision", nullable: false, comment: "該小時最低值"),
                    average = table.Column<double>(type: "double precision", nullable: false, comment: "依各數值持續時間加權的平均值"),
                    maximum = table.Column<double>(type: "double precision", nullable: false, comment: "該小時最高值"),
                    good_seconds = table.Column<double>(type: "double precision", nullable: false, comment: "該小時有有效讀值的秒數")
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_point_hours_pkey", x => new { x.point_id, x.hour_at });
                    table.CheckConstraint("scada_point_hours_values_check", "minimum <= maximum AND good_seconds > 0 AND good_seconds <= 3600");
                    table.ForeignKey(
                        name: "scada_point_hours_point_id_fkey",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "點位每小時統計，供月、年曲線與報表使用");

            migrationBuilder.CreateTable(
                name: "scada_point_recordings",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "點位識別碼"),
                    started_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "這一段開始記錄的時間"),
                    recorded_until = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "最後一次確認仍在記錄的時間；停機、停止記錄後不再更新")
                },
                constraints: table =>
                {
                    table.PrimaryKey("scada_point_recordings_pkey", x => new { x.point_id, x.started_at });
                    table.CheckConstraint("scada_point_recordings_range_check", "recorded_until >= started_at");
                    table.ForeignKey(
                        name: "scada_point_recordings_point_id_fkey",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "點位實際持續記錄的時段；時段以外不可沿用前一筆讀值");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_point_hours");

            migrationBuilder.DropTable(
                name: "scada_point_recordings");
        }
    }
}
