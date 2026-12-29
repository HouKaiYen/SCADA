using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class HistoryRetention : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "name",
                table: "site_configuration",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true,
                comment: "案場名稱，顯示於頁首；未設定為空");

            migrationBuilder.CreateTable(
                name: "scada_history_retention",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false, comment: "固定為 1"),
                    point_years = table.Column<int>(type: "integer", nullable: false, comment: "一般點位的保存年數"),
                    energy_years = table.Column<int>(type: "integer", nullable: false, comment: "能源管理設備（電表與水表）點位的保存年數"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_history_retention", x => x.id);
                    table.CheckConstraint("ck_history_retention_single", "id = 1");
                    table.CheckConstraint("ck_history_retention_years", "point_years BETWEEN 1 AND 20 AND energy_years BETWEEN 1 AND 20");
                },
                comment: "歷史讀值的保存期限（單一列）；沒有資料列時使用預設 3 年");

            migrationBuilder.CreateTable(
                name: "scada_reliability_carryovers",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    effective_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "可靠度設定的生效時間，與設定版本對應"),
                    through = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, comment: "累計到此時間為止（不含）"),
                    operating = table.Column<TimeSpan>(type: "interval", nullable: false, comment: "累計運轉時間"),
                    overload = table.Column<TimeSpan>(type: "interval", nullable: false, comment: "累計過載時間"),
                    offline = table.Column<TimeSpan>(type: "interval", nullable: false, comment: "累計離線時間")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_reliability_carryovers", x => new { x.equipment_id, x.effective_at });
                },
                comment: "過期讀值刪除前保存的可靠度累計，之後的計算由此接續");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_history_retention");

            migrationBuilder.DropTable(
                name: "scada_reliability_carryovers");

            migrationBuilder.DropColumn(
                name: "name",
                table: "site_configuration");
        }
    }
}
