using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class VirtualMeterReactivePower : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_virtual_meters_items",
                table: "scada_virtual_meters");

            migrationBuilder.AddColumn<bool>(
                name: "show_power_factor",
                table: "scada_virtual_meters",
                type: "boolean",
                nullable: false,
                defaultValue: true,
                comment: "卡片是否顯示功率因數");

            migrationBuilder.AddColumn<bool>(
                name: "show_reactive_power",
                table: "scada_virtual_meters",
                type: "boolean",
                nullable: false,
                defaultValue: true,
                comment: "卡片是否顯示虛功率");

            // 原本兩項都顯示的改為全部顯示，只選一項的維持原選擇
            migrationBuilder.Sql("""
                UPDATE scada_virtual_meters
                SET show_reactive_power = false, show_power_factor = false
                WHERE NOT (show_power AND show_energy);
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_virtual_meters_items",
                table: "scada_virtual_meters",
                sql: "show_power OR show_reactive_power OR show_power_factor OR show_energy");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // 舊版只有功率與累計電量，兩項都沒選的改為都顯示
            migrationBuilder.Sql("""
                UPDATE scada_virtual_meters
                SET show_power = true, show_energy = true
                WHERE NOT (show_power OR show_energy);
                """);

            migrationBuilder.DropCheckConstraint(
                name: "ck_virtual_meters_items",
                table: "scada_virtual_meters");

            migrationBuilder.DropColumn(
                name: "show_power_factor",
                table: "scada_virtual_meters");

            migrationBuilder.DropColumn(
                name: "show_reactive_power",
                table: "scada_virtual_meters");

            migrationBuilder.AddCheckConstraint(
                name: "ck_virtual_meters_items",
                table: "scada_virtual_meters",
                sql: "show_power OR show_energy");
        }
    }
}
