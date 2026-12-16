using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ModbusConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_modbus_connections",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    transport = table.Column<string>(type: "text", nullable: false),
                    host = table.Column<string>(type: "text", nullable: true),
                    port = table.Column<int>(type: "integer", nullable: true),
                    serial_port = table.Column<string>(type: "text", nullable: true),
                    baud_rate = table.Column<int>(type: "integer", nullable: true),
                    data_bits = table.Column<int>(type: "integer", nullable: true),
                    parity = table.Column<string>(type: "text", nullable: true),
                    stop_bits = table.Column<int>(type: "integer", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_modbus_connections", x => x.id);
                    table.UniqueConstraint("AK_scada_modbus_connections_id_transport", x => new { x.id, x.transport });
                    table.CheckConstraint("ck_modbus_connection_parameters", "(transport = 'tcp' AND host IS NOT NULL AND btrim(host) <> ''\n    AND port IS NOT NULL AND port BETWEEN 1 AND 65535\n    AND serial_port IS NULL AND baud_rate IS NULL AND data_bits IS NULL\n    AND parity IS NULL AND stop_bits IS NULL)\nOR\n(transport = 'rtu' AND host IS NULL AND port IS NULL\n    AND serial_port IS NOT NULL AND serial_port ~ '^COM[1-9][0-9]*$'\n    AND baud_rate IS NOT NULL AND baud_rate > 0 AND data_bits = 8 AND data_bits IS NOT NULL\n    AND parity IS NOT NULL AND parity IN ('none', 'even', 'odd')\n    AND stop_bits IS NOT NULL AND stop_bits IN (1, 2))");
                });

            migrationBuilder.CreateTable(
                name: "scada_modbus_points",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false),
                    area = table.Column<string>(type: "text", nullable: false),
                    address = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_modbus_points", x => x.point_id);
                    table.CheckConstraint("ck_modbus_point_address", "area IN ('coil', 'discreteInput', 'inputRegister', 'holdingRegister') AND address BETWEEN 0 AND 65535");
                    table.ForeignKey(
                        name: "FK_scada_modbus_points_scada_points_point_id",
                        column: x => x.point_id,
                        principalTable: "scada_points",
                        principalColumn: "id");
                });

            migrationBuilder.CreateTable(
                name: "scada_modbus_devices",
                columns: table => new
                {
                    device_id = table.Column<Guid>(type: "uuid", nullable: false),
                    connection_id = table.Column<Guid>(type: "uuid", nullable: false),
                    transport = table.Column<string>(type: "text", nullable: false),
                    unit_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_modbus_devices", x => x.device_id);
                    table.CheckConstraint("ck_modbus_device_unit_id", "(transport = 'tcp' AND unit_id BETWEEN 0 AND 255) OR (transport = 'rtu' AND unit_id BETWEEN 1 AND 247)");
                    table.ForeignKey(
                        name: "FK_scada_modbus_devices_scada_devices_device_id",
                        column: x => x.device_id,
                        principalTable: "scada_devices",
                        principalColumn: "id");
                    table.ForeignKey(
                        name: "FK_scada_modbus_devices_scada_modbus_connections_connection_id~",
                        columns: x => new { x.connection_id, x.transport },
                        principalTable: "scada_modbus_connections",
                        principalColumns: new[] { "id", "transport" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_scada_modbus_connections_serial_port",
                table: "scada_modbus_connections",
                column: "serial_port",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_scada_modbus_devices_connection_id_unit_id",
                table: "scada_modbus_devices",
                columns: new[] { "connection_id", "unit_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_modbus_devices");

            migrationBuilder.DropTable(
                name: "scada_modbus_points");

            migrationBuilder.DropTable(
                name: "scada_modbus_connections");
        }
    }
}
