using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class CommunicationEnabledFlags : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "enabled",
                table: "scada_modbus_devices",
                type: "boolean",
                nullable: false,
                defaultValue: true,
                comment: "是否啟用輪詢；停用時採集不讀取此站號，其點位品質為已停用");

            migrationBuilder.AddColumn<bool>(
                name: "enabled",
                table: "scada_modbus_connections",
                type: "boolean",
                nullable: false,
                defaultValue: true,
                comment: "是否啟用輪詢；停用時採集不讀取此連線下任何站號，其點位品質為已停用");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "enabled",
                table: "scada_modbus_devices");

            migrationBuilder.DropColumn(
                name: "enabled",
                table: "scada_modbus_connections");
        }
    }
}
