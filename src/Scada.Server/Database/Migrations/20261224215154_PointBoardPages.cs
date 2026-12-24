using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointBoardPages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "kind",
                table: "site_pages",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "plan",
                comment: "頁面類型：plan 平面圖、board 點位總表；建立後不可變更");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容：平面圖頁為 {lights 燈具}（設備與點位位置另存標記表），點位總表為 {sections 分區與格子}",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容 {lights 燈具}；設備與點位的位置另存標記表");

            migrationBuilder.CreateTable(
                name: "scada_equipment_placements",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "出現在哪個子系統"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "出現在哪個平面圖頁")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_placements", x => new { x.equipment_id, x.subsystem_id, x.page_id });
                    table.ForeignKey(
                        name: "fk_equipment_placements_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_equipment_placements_subsystem_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "site_subsystem_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備另外出現的平面圖頁（所在頁面記在設備本身）");

            migrationBuilder.CreateTable(
                name: "scada_point_placements",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "出現在哪個子系統"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "出現在哪個平面圖頁")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_point_placements", x => new { x.point_id, x.subsystem_id, x.page_id });
                    table.ForeignKey(
                        name: "fk_point_placements_point",
                        column: x => x.point_id,
                        principalTable: "scada_equipment_points",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_point_placements_subsystem_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "site_subsystem_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "單一設備點位另外出現的平面圖頁");

            migrationBuilder.AddCheckConstraint(
                name: "ck_site_pages_board_plan",
                table: "site_pages",
                sql: "kind <> 'board' OR plan_id IS NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_site_pages_kind",
                table: "site_pages",
                sql: "kind IN ('plan', 'board')");

            migrationBuilder.CreateIndex(
                name: "ix_equipment_placements_page",
                table: "scada_equipment_placements",
                columns: new[] { "subsystem_id", "page_id" });

            migrationBuilder.CreateIndex(
                name: "ix_point_placements_page",
                table: "scada_point_placements",
                columns: new[] { "subsystem_id", "page_id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_equipment_placements");

            migrationBuilder.DropTable(
                name: "scada_point_placements");

            migrationBuilder.DropCheckConstraint(
                name: "ck_site_pages_board_plan",
                table: "site_pages");

            migrationBuilder.DropCheckConstraint(
                name: "ck_site_pages_kind",
                table: "site_pages");

            migrationBuilder.DropColumn(
                name: "kind",
                table: "site_pages");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容 {lights 燈具}；設備與點位的位置另存標記表",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容：平面圖頁為 {lights 燈具}（設備與點位位置另存標記表），點位總表為 {sections 分區與格子}");
        }
    }
}
