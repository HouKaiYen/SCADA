using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class DemandSheddingDecisions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_demand_shedding_settings_equipment",
                table: "scada_demand_shedding_settings");

            migrationBuilder.DropCheckConstraint(
                name: "ck_demand_shedding_events_direction",
                table: "scada_demand_shedding_events");

            migrationBuilder.AlterColumn<string>(
                name: "direction",
                table: "scada_demand_shedding_events",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "shed 卸載、restore 復歸、end 停用時結束",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldComment: "shed 卸載、restore 復歸");

            migrationBuilder.AlterColumn<double>(
                name: "demand_kw",
                table: "scada_demand_shedding_events",
                type: "double precision",
                nullable: true,
                comment: "當時的實際需量（kW）；停用時結束沒有數值",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "當時的實際需量（kW）");

            migrationBuilder.AddColumn<Guid>(
                name: "switch_point_id",
                table: "scada_demand_shedding_devices",
                type: "uuid",
                nullable: true,
                comment: "指定的啟停點位；空值代表自動判斷");

            migrationBuilder.AddCheckConstraint(
                name: "ck_demand_shedding_events_direction",
                table: "scada_demand_shedding_events",
                sql: "direction IN ('shed', 'restore', 'end')");

            migrationBuilder.AddForeignKey(
                name: "fk_demand_shedding_devices_switch_point",
                table: "scada_demand_shedding_devices",
                column: "switch_point_id",
                principalTable: "scada_equipment_points",
                principalColumn: "point_id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "fk_demand_shedding_settings_equipment",
                table: "scada_demand_shedding_settings",
                column: "source_equipment_id",
                principalTable: "scada_equipment",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_demand_shedding_devices_switch_point",
                table: "scada_demand_shedding_devices");

            migrationBuilder.DropForeignKey(
                name: "fk_demand_shedding_settings_equipment",
                table: "scada_demand_shedding_settings");

            migrationBuilder.DropCheckConstraint(
                name: "ck_demand_shedding_events_direction",
                table: "scada_demand_shedding_events");

            migrationBuilder.DropColumn(
                name: "switch_point_id",
                table: "scada_demand_shedding_devices");

            migrationBuilder.AlterColumn<string>(
                name: "direction",
                table: "scada_demand_shedding_events",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "shed 卸載、restore 復歸",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldComment: "shed 卸載、restore 復歸、end 停用時結束");

            migrationBuilder.AlterColumn<double>(
                name: "demand_kw",
                table: "scada_demand_shedding_events",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0,
                comment: "當時的實際需量（kW）",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldNullable: true,
                oldComment: "當時的實際需量（kW）；停用時結束沒有數值");

            migrationBuilder.AddCheckConstraint(
                name: "ck_demand_shedding_events_direction",
                table: "scada_demand_shedding_events",
                sql: "direction IN ('shed', 'restore')");

            migrationBuilder.AddForeignKey(
                name: "fk_demand_shedding_settings_equipment",
                table: "scada_demand_shedding_settings",
                column: "source_equipment_id",
                principalTable: "scada_equipment",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }
    }
}
