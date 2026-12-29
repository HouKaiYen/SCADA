using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class CommunicationConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "note",
                table: "scada_points",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true,
                comment: "備註（通訊位址的說明）");

            migrationBuilder.AddColumn<int>(
                name: "retries",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: false,
                defaultValue: 1,
                comment: "逾時後的重試次數，0–5");

            migrationBuilder.AddColumn<int>(
                name: "timeout_ms",
                table: "scada_modbus_connections",
                type: "integer",
                nullable: false,
                defaultValue: 1000,
                comment: "等待回應的逾時（毫秒），100–10000");

            migrationBuilder.CreateIndex(
                name: "ux_modbus_connections_tcp_endpoint",
                table: "scada_modbus_connections",
                columns: new[] { "host", "port" },
                unique: true,
                filter: "transport = 'tcp'");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_connection_retries",
                table: "scada_modbus_connections",
                sql: "retries BETWEEN 0 AND 5");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_connection_timeout",
                table: "scada_modbus_connections",
                sql: "timeout_ms BETWEEN 100 AND 10000");

            // 通訊模組（連線下的站號）以此類別標示，與一般設備區分。
            migrationBuilder.InsertData(
                table: "scada_device_categories",
                columns: ["code", "name"],
                values: ["communication-module", "通訊模組"]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "scada_device_categories",
                keyColumn: "code",
                keyValue: "communication-module");

            migrationBuilder.DropIndex(
                name: "ux_modbus_connections_tcp_endpoint",
                table: "scada_modbus_connections");

            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_connection_retries",
                table: "scada_modbus_connections");

            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_connection_timeout",
                table: "scada_modbus_connections");

            migrationBuilder.DropColumn(
                name: "note",
                table: "scada_points");

            migrationBuilder.DropColumn(
                name: "retries",
                table: "scada_modbus_connections");

            migrationBuilder.DropColumn(
                name: "timeout_ms",
                table: "scada_modbus_connections");
        }
    }
}
