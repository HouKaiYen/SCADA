using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ConnectionRoundPause : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "round_pause_ms",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: false,
                defaultValue: 100,
                comment: "每輪讀完後的休息時間（毫秒），0–60000；0 為立即再讀");

            migrationBuilder.AddColumn<int>(
                name: "round_pause_ms",
                table: "scada_bacnet_devices",
                type: "integer",
                nullable: false,
                defaultValue: 100,
                comment: "每輪讀完後的休息時間（毫秒），0–60000；0 為立即再讀");

            // 序列線的速度已受鮑率限制，讀完立即再讀
            migrationBuilder.Sql("UPDATE scada_modbus_connections SET round_pause_ms = 0 WHERE transport = 'rtu';");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_connection_round_pause",
                table: "scada_modbus_connections",
                sql: "round_pause_ms BETWEEN 0 AND 60000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_bacnet_device_round_pause",
                table: "scada_bacnet_devices",
                sql: "round_pause_ms BETWEEN 0 AND 60000");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_connection_round_pause",
                table: "scada_modbus_connections");

            migrationBuilder.DropCheckConstraint(
                name: "ck_bacnet_device_round_pause",
                table: "scada_bacnet_devices");

            migrationBuilder.DropColumn(
                name: "round_pause_ms",
                table: "scada_modbus_connections");

            migrationBuilder.DropColumn(
                name: "round_pause_ms",
                table: "scada_bacnet_devices");
        }
    }
}
