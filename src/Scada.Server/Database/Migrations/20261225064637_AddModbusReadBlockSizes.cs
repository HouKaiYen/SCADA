using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddModbusReadBlockSizes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "coil_block",
                table: "scada_modbus_devices",
                type: "integer",
                nullable: true,
                comment: "批次讀取每次最多的線圈與接點數（1–2000），空值使用預設 512");

            migrationBuilder.AddColumn<int>(
                name: "register_block",
                table: "scada_modbus_devices",
                type: "integer",
                nullable: true,
                comment: "批次讀取每次最多的暫存器數（1–125），空值使用預設 64");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_device_coil_block",
                table: "scada_modbus_devices",
                sql: "coil_block BETWEEN 1 AND 2000");

            migrationBuilder.AddCheckConstraint(
                name: "ck_modbus_device_register_block",
                table: "scada_modbus_devices",
                sql: "register_block BETWEEN 1 AND 125");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_device_coil_block",
                table: "scada_modbus_devices");

            migrationBuilder.DropCheckConstraint(
                name: "ck_modbus_device_register_block",
                table: "scada_modbus_devices");

            migrationBuilder.DropColumn(
                name: "coil_block",
                table: "scada_modbus_devices");

            migrationBuilder.DropColumn(
                name: "register_block",
                table: "scada_modbus_devices");
        }
    }
}
