using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class SiteConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "site_configuration",
                columns: table => new
                {
                    singleton = table.Column<bool>(type: "boolean", nullable: false, comment: "固定為 true，確保只有一列"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_configuration", x => x.singleton);
                    table.CheckConstraint("ck_site_configuration_singleton", "singleton");
                },
                comment: "案場配置的版本（單列），整份頁面與子系統設定儲存時遞增");

            migrationBuilder.CreateTable(
                name: "site_pages",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "頁面識別碼"),
                    name = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false, comment: "頁面名稱，忽略大小寫不可重複"),
                    sort_order = table.Column<int>(type: "integer", nullable: false, comment: "清單順序，由下到上，0 為最下方")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_pages", x => x.id);
                    table.CheckConstraint("ck_site_pages_name", "length(trim(name)) > 0");
                },
                comment: "案場頁面：樓層、棟別樓層、機房或系統圖，全案場共用一份清單");

            migrationBuilder.CreateTable(
                name: "site_subsystems",
                columns: table => new
                {
                    id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼，例如 parking、lighting，合法清單由伺服器常數定義"),
                    enabled = table.Column<bool>(type: "boolean", nullable: false, comment: "是否啟用")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_subsystems", x => x.id);
                    table.CheckConstraint("ck_site_subsystems_id", "length(trim(id)) > 0");
                },
                comment: "子系統啟用狀態；沒有資料的子系統視為未啟用");

            migrationBuilder.CreateTable(
                name: "site_subsystem_pages",
                columns: table => new
                {
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼"),
                    page_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "頁面識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_subsystem_pages", x => new { x.subsystem_id, x.page_id });
                    table.ForeignKey(
                        name: "fk_site_subsystem_pages_page",
                        column: x => x.page_id,
                        principalTable: "site_pages",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_site_subsystem_pages_subsystem",
                        column: x => x.subsystem_id,
                        principalTable: "site_subsystems",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "子系統使用哪些頁面（子系統與頁面的勾選矩陣）");

            migrationBuilder.CreateIndex(
                name: "ix_site_subsystem_pages_page",
                table: "site_subsystem_pages",
                column: "page_id");

            // 運算式索引 EF Core 無法描述：頁面名稱忽略大小寫唯一
            migrationBuilder.Sql("CREATE UNIQUE INDEX ux_site_pages_name ON site_pages (lower(name));");
            // 版本列：頁面與子系統初始無資料，修訂號從 0 開始
            migrationBuilder.Sql("INSERT INTO site_configuration (singleton, revision) VALUES (true, 0);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "site_configuration");

            migrationBuilder.DropTable(
                name: "site_subsystem_pages");

            migrationBuilder.DropTable(
                name: "site_pages");

            migrationBuilder.DropTable(
                name: "site_subsystems");
        }
    }
}
