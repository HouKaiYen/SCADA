using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class SitePlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "sort_order",
                table: "site_subsystems",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                comment: "子系統顯示順序，由小到大；導覽、清單與選單依此排列");

            migrationBuilder.AddColumn<Guid>(
                name: "plan_id",
                table: "site_pages",
                type: "uuid",
                nullable: true,
                comment: "頁面使用的平面圖，沒有圖面時為空");

            migrationBuilder.CreateTable(
                name: "site_plans",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "圖檔識別碼"),
                    name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false, comment: "上傳時的檔名"),
                    media_type = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "圖檔格式，image/png 或 image/jpeg，依檔案內容判斷"),
                    width = table.Column<int>(type: "integer", nullable: false, comment: "圖片寬度（像素）"),
                    height = table.Column<int>(type: "integer", nullable: false, comment: "圖片高度（像素）"),
                    content = table.Column<byte[]>(type: "bytea", nullable: false, comment: "圖檔內容"),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, comment: "上傳時間；沒有頁面使用且超過一天的圖檔於儲存案場配置時清除")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_plans", x => x.id);
                    table.CheckConstraint("ck_site_plans_size", "width > 0 AND height > 0");
                },
                comment: "頁面平面圖的圖檔，多個頁面可共用同一張");

            migrationBuilder.CreateIndex(
                name: "ix_site_pages_plan",
                table: "site_pages",
                column: "plan_id");

            migrationBuilder.AddForeignKey(
                name: "fk_site_pages_plan",
                table: "site_pages",
                column: "plan_id",
                principalTable: "site_plans",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_site_pages_plan",
                table: "site_pages");

            migrationBuilder.DropTable(
                name: "site_plans");

            migrationBuilder.DropIndex(
                name: "ix_site_pages_plan",
                table: "site_pages");

            migrationBuilder.DropColumn(
                name: "sort_order",
                table: "site_subsystems");

            migrationBuilder.DropColumn(
                name: "plan_id",
                table: "site_pages");
        }
    }
}
