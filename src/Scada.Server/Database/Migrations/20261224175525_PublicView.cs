using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PublicView : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "public_view",
                table: "site_subsystems",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "是否開放內部網路免登入查看；停用子系統時一併清除");

            migrationBuilder.AddColumn<int>(
                name: "public_view_revision",
                table: "site_configuration",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                comment: "免登入查看設定的修訂號，與案場配置分開遞增");

            migrationBuilder.CreateTable(
                name: "site_internal_networks",
                columns: table => new
                {
                    network = table.Column<string>(type: "character varying(18)", maxLength: 18, nullable: false, comment: "IPv4 網段（網路位址/前綴，/8 到 /32）"),
                    excluded = table.Column<bool>(type: "boolean", nullable: false, comment: "是否為排除位址（例如路由器）；排除優先於內部網段"),
                    description = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false, comment: "說明")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_site_internal_networks", x => x.network);
                },
                comment: "免登入查看的內部網段與排除位址；沒有任何未排除的網段時所有人都要登入");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "site_internal_networks");

            migrationBuilder.DropColumn(
                name: "public_view",
                table: "site_subsystems");

            migrationBuilder.DropColumn(
                name: "public_view_revision",
                table: "site_configuration");
        }
    }
}
