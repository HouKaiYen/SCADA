using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class BoardHomeReplacesFirePanel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 原本不放平面圖的受信總機改以消防排序第一張點位總表為所在頁面；沒有總表時維持空白
            migrationBuilder.Sql("""
                UPDATE scada_equipment SET page_id = (
                    SELECT page.id FROM site_subsystem_pages link JOIN site_pages page ON page.id = link.page_id
                    WHERE link.subsystem_id = 'fire' AND page.kind = 'board'
                    ORDER BY page.sort_order LIMIT 1)
                WHERE subsystem_id = 'fire' AND fire_panel AND page_id IS NULL
                """);

            migrationBuilder.DropColumn(
                name: "fire_panel",
                table: "scada_equipment");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "fire_panel",
                table: "scada_equipment",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "消防：此設備為受信總機");

            // 舊版沒有所在頁面的消防設備只有受信總機，且不接受以點位總表為所在頁面
            migrationBuilder.Sql("""
                UPDATE scada_equipment SET fire_panel = true, page_id = NULL
                WHERE subsystem_id = 'fire'
                    AND (page_id IS NULL OR page_id IN (SELECT id FROM site_pages WHERE kind = 'board'))
                """);
        }
    }
}
