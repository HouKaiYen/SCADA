using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class Cameras : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_cameras",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "攝影機識別碼"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "所在頁面"),
                    number = table.Column<int>(type: "integer", nullable: false, comment: "頁面內的編號"),
                    name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false, comment: "名稱"),
                    x = table.Column<double>(type: "double precision", nullable: false, comment: "圖面橫向位置（百分比）"),
                    y = table.Column<double>(type: "double precision", nullable: false, comment: "圖面縱向位置（百分比）"),
                    bearing = table.Column<double>(type: "double precision", nullable: false, comment: "朝向，0 度朝圖面上方、順時針"),
                    field_of_view = table.Column<double>(type: "double precision", nullable: false, comment: "水平視角（度）"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改"),
                    protected_password = table.Column<string>(type: "text", nullable: true, comment: "加密後的影像來源密碼"),
                    url = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true, comment: "影像連結，不含帳號密碼；空值為尚未設定"),
                    username = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true, comment: "影像來源帳號")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_cameras", x => x.id);
                    table.CheckConstraint("ck_cameras_name", "length(trim(name)) > 0");
                    table.CheckConstraint("ck_cameras_number", "number > 0");
                    table.CheckConstraint("ck_cameras_position", "x BETWEEN 0 AND 100 AND y BETWEEN 0 AND 100");
                    table.CheckConstraint("ck_cameras_source", "url IS NOT NULL OR (username IS NULL AND protected_password IS NULL)");
                    table.CheckConstraint("ck_cameras_view", "bearing >= 0 AND bearing < 360 AND field_of_view BETWEEN 15 AND 150");
                    table.ForeignKey(
                        name: "fk_cameras_page",
                        column: x => x.page_id,
                        principalTable: "site_pages",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "監視頁面上的攝影機");

            migrationBuilder.CreateTable(
                name: "scada_elevator_cameras",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "電梯的設備識別碼"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改"),
                    protected_password = table.Column<string>(type: "text", nullable: true, comment: "加密後的影像來源密碼"),
                    url = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true, comment: "影像連結，不含帳號密碼；空值為尚未設定"),
                    username = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true, comment: "影像來源帳號")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_elevator_cameras", x => x.equipment_id);
                    table.CheckConstraint("ck_elevator_cameras_source", "url IS NOT NULL OR (username IS NULL AND protected_password IS NULL)");
                    table.ForeignKey(
                        name: "fk_elevator_cameras_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "電梯的車廂監視器");

            migrationBuilder.CreateIndex(
                name: "ux_cameras_page_number",
                table: "scada_cameras",
                columns: new[] { "page_id", "number" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_cameras");

            migrationBuilder.DropTable(
                name: "scada_elevator_cameras");
        }
    }
}
