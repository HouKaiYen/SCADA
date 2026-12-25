using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class VersionCameraPasswords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "camera_passwords",
                table: "scada_config_versions",
                type: "jsonb",
                nullable: true,
                comment: "以本機金鑰加密的攝影機密碼（資料表:識別碼 對應密文）；較早儲存的版本為空");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "camera_passwords",
                table: "scada_config_versions");
        }
    }
}
