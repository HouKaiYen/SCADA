using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class GraphicPageRelations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "subsystem_id",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "子系統代碼");

            migrationBuilder.AddColumn<Guid>(
                name: "page_id",
                table: "scada_graphic_pages",
                type: "uuid",
                nullable: true,
                comment: "頁面識別碼");

            // 子系統頁面的版面依代碼找出所屬的子系統與頁面；自帶背景的舊圖控與頁面已不使用的版面刪除
            migrationBuilder.Sql("""
                UPDATE scada_graphic_pages AS page SET subsystem_id = link.subsystem_id, page_id = link.page_id
                FROM site_subsystem_pages AS link WHERE page.slug = link.subsystem_id || '-' || link.page_id::text;
                DELETE FROM scada_graphic_pages WHERE page_id IS NULL;
                """);

            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_graphic_pages",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "slug",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "background",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "media_type",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "title",
                table: "scada_graphic_pages");

            migrationBuilder.AlterTable(
                name: "scada_graphic_pages",
                comment: "子系統頁面的圖控版面",
                oldComment: "圖控頁面");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容 {lights 燈具}；設備與點位的位置另存標記表",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容：舊圖控為點位標記陣列；子系統頁面為 {positions 設備位置, lights 燈具}");

            migrationBuilder.AddPrimaryKey(
                name: "pk_graphic_pages",
                table: "scada_graphic_pages",
                columns: new[] { "subsystem_id", "page_id" });

            migrationBuilder.CreateTable(
                name: "scada_graphic_equipment_markers",
                columns: table => new
                {
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "頁面識別碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    x = table.Column<double>(type: "double precision", nullable: false, comment: "水平位置，圖面寬度的百分比"),
                    y = table.Column<double>(type: "double precision", nullable: false, comment: "垂直位置，圖面高度的百分比")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_graphic_equipment_markers", x => new { x.subsystem_id, x.page_id, x.equipment_id });
                    table.CheckConstraint("ck_graphic_equipment_markers_position", "x BETWEEN 0 AND 100 AND y BETWEEN 0 AND 100");
                    table.ForeignKey(
                        name: "fk_graphic_equipment_markers_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_graphic_equipment_markers_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "scada_graphic_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備在圖控版面上的位置");

            migrationBuilder.CreateTable(
                name: "scada_graphic_point_markers",
                columns: table => new
                {
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "頁面識別碼"),
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    x = table.Column<double>(type: "double precision", nullable: false, comment: "水平位置，圖面寬度的百分比"),
                    y = table.Column<double>(type: "double precision", nullable: false, comment: "垂直位置，圖面高度的百分比")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_graphic_point_markers", x => new { x.subsystem_id, x.page_id, x.point_id });
                    table.CheckConstraint("ck_graphic_point_markers_position", "x BETWEEN 0 AND 100 AND y BETWEEN 0 AND 100");
                    table.ForeignKey(
                        name: "fk_graphic_point_markers_page",
                        columns: x => new { x.subsystem_id, x.page_id },
                        principalTable: "scada_graphic_pages",
                        principalColumns: new[] { "subsystem_id", "page_id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_graphic_point_markers_point",
                        column: x => x.point_id,
                        principalTable: "scada_equipment_points",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "單一設備點位另外放在圖控版面上的位置");

            // 版面 JSON 中的位置搬到標記表，引用的設備或點位已不存在者略過；版面只留燈具
            migrationBuilder.Sql("""
                CREATE TEMPORARY TABLE legacy_markers ON COMMIT DROP AS
                SELECT page.subsystem_id, page.page_id, lower(item ->> 'equipmentId') AS key,
                    (item ->> 'x')::double precision AS x, (item ->> 'y')::double precision AS y
                FROM scada_graphic_pages AS page
                CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(page.layout -> 'positions') = 'array'
                    THEN page.layout -> 'positions' ELSE '[]'::jsonb END) AS item;

                INSERT INTO scada_graphic_equipment_markers (subsystem_id, page_id, equipment_id, x, y)
                SELECT DISTINCT ON (marker.subsystem_id, marker.page_id, equipment.id)
                    marker.subsystem_id, marker.page_id, equipment.id, marker.x, marker.y
                FROM legacy_markers AS marker JOIN scada_equipment AS equipment ON equipment.id::text = marker.key
                WHERE marker.x BETWEEN 0 AND 100 AND marker.y BETWEEN 0 AND 100;

                INSERT INTO scada_graphic_point_markers (subsystem_id, page_id, point_id, x, y)
                SELECT DISTINCT ON (marker.subsystem_id, marker.page_id, point.point_id)
                    marker.subsystem_id, marker.page_id, point.point_id, marker.x, marker.y
                FROM legacy_markers AS marker
                JOIN scada_equipment_points AS point ON 'point:' || point.point_id::text = marker.key
                WHERE marker.x BETWEEN 0 AND 100 AND marker.y BETWEEN 0 AND 100;

                UPDATE scada_graphic_pages SET layout = jsonb_build_object('lights',
                    CASE WHEN jsonb_typeof(layout -> 'lights') = 'array' THEN layout -> 'lights' ELSE '[]'::jsonb END);
                """);

            migrationBuilder.AddForeignKey(
                name: "fk_graphic_pages_subsystem_page",
                table: "scada_graphic_pages",
                columns: new[] { "subsystem_id", "page_id" },
                principalTable: "site_subsystem_pages",
                principalColumns: new[] { "subsystem_id", "page_id" },
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 舊結構需要代碼與標題，版面無法換回，刪除
            migrationBuilder.Sql("DELETE FROM scada_graphic_pages;");

            migrationBuilder.DropForeignKey(
                name: "fk_graphic_pages_subsystem_page",
                table: "scada_graphic_pages");

            migrationBuilder.DropTable(
                name: "scada_graphic_equipment_markers");

            migrationBuilder.DropTable(
                name: "scada_graphic_point_markers");

            migrationBuilder.DropPrimaryKey(
                name: "pk_graphic_pages",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "subsystem_id",
                table: "scada_graphic_pages");

            migrationBuilder.DropColumn(
                name: "page_id",
                table: "scada_graphic_pages");

            migrationBuilder.AlterTable(
                name: "scada_graphic_pages",
                comment: "圖控頁面",
                oldComment: "子系統頁面的圖控版面");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容：舊圖控為點位標記陣列；子系統頁面為 {positions 設備位置, lights 燈具}",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容 {lights 燈具}；設備與點位的位置另存標記表");

            migrationBuilder.AddColumn<string>(
                name: "slug",
                table: "scada_graphic_pages",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "",
                comment: "頁面代碼，例如 {子系統}-{頁面}");

            migrationBuilder.AddColumn<byte[]>(
                name: "background",
                table: "scada_graphic_pages",
                type: "bytea",
                nullable: true,
                comment: "背景圖檔內容；子系統頁面沒有背景，平面圖取自案場配置");

            migrationBuilder.AddColumn<string>(
                name: "media_type",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "背景圖檔格式，例如 image/png；子系統頁面沒有背景");

            migrationBuilder.AddColumn<string>(
                name: "title",
                table: "scada_graphic_pages",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                defaultValue: "",
                comment: "頁面標題");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_graphic_pages",
                table: "scada_graphic_pages",
                column: "slug");
        }
    }
}
