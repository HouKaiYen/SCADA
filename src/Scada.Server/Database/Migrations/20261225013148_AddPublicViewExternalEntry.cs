using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddPublicViewExternalEntry : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "public_view_external",
                table: "site_configuration",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "是否允許經對外入口連入者免登入查看開放的子系統");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "public_view_external",
                table: "site_configuration");
        }
    }
}
