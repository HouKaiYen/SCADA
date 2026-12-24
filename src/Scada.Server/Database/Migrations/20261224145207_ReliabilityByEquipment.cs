using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ReliabilityByEquipment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_scada_reliability_bindings_scada_devices_device_id",
                table: "scada_reliability_bindings");

            migrationBuilder.DropForeignKey(
                name: "FK_scada_reliability_bindings_scada_points_fault_point_id",
                table: "scada_reliability_bindings");

            migrationBuilder.DropForeignKey(
                name: "FK_scada_reliability_bindings_scada_points_operating_point_id",
                table: "scada_reliability_bindings");

            migrationBuilder.RenameColumn(
                name: "device_id",
                table: "scada_reliability_bindings",
                newName: "equipment_id");

            migrationBuilder.AlterColumn<Guid>(
                name: "operating_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: true,
                comment: "運轉狀態點位識別碼；點位移除時清空",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "運轉狀態點位識別碼");

            migrationBuilder.AlterColumn<Guid>(
                name: "fault_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: true,
                comment: "故障點位識別碼；點位移除時清空",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "故障點位識別碼");

            // 既有設定由運轉點位找出所屬設備，找不到者（沒有所屬設備的點位）刪除；
            // 以「運轉與過載為同一訊號」記錄的待重新選擇設定改為兩個點位皆空。
            migrationBuilder.Sql("""
                DELETE FROM scada_reliability_bindings AS binding WHERE NOT EXISTS (
                    SELECT 1 FROM scada_equipment_points AS point WHERE point.point_id = binding.operating_point_id);
                UPDATE scada_reliability_bindings AS binding SET equipment_id = point.equipment_id
                FROM scada_equipment_points AS point WHERE point.point_id = binding.operating_point_id;
                UPDATE scada_reliability_bindings AS binding SET fault_point_id = NULL WHERE NOT EXISTS (
                    SELECT 1 FROM scada_equipment_points AS point
                    WHERE point.equipment_id = binding.equipment_id AND point.point_id = binding.fault_point_id);
                UPDATE scada_reliability_bindings SET operating_point_id = NULL, fault_point_id = NULL
                WHERE operating_point_id = fault_point_id AND operating_value = fault_value;
                """);

            migrationBuilder.AddForeignKey(
                name: "fk_reliability_equipment",
                table: "scada_reliability_bindings",
                column: "equipment_id",
                principalTable: "scada_equipment",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "fk_reliability_fault_point",
                table: "scada_reliability_bindings",
                columns: new[] { "equipment_id", "fault_point_id" },
                principalTable: "scada_equipment_points",
                principalColumns: new[] { "equipment_id", "point_id" });

            migrationBuilder.AddForeignKey(
                name: "fk_reliability_operating_point",
                table: "scada_reliability_bindings",
                columns: new[] { "equipment_id", "operating_point_id" },
                principalTable: "scada_equipment_points",
                principalColumns: new[] { "equipment_id", "point_id" });

            // EF Core 無法描述的約束：刪除點位時只清空該欄（保留 equipment_id），需 PostgreSQL 15 以上的 SET NULL (欄位)
            migrationBuilder.Sql("""
                ALTER TABLE scada_reliability_bindings DROP CONSTRAINT fk_reliability_operating_point,
                    ADD CONSTRAINT fk_reliability_operating_point FOREIGN KEY (equipment_id, operating_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (operating_point_id);
                ALTER TABLE scada_reliability_bindings DROP CONSTRAINT fk_reliability_fault_point,
                    ADD CONSTRAINT fk_reliability_fault_point FOREIGN KEY (equipment_id, fault_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (fault_point_id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_reliability_equipment",
                table: "scada_reliability_bindings");

            migrationBuilder.DropForeignKey(
                name: "fk_reliability_fault_point",
                table: "scada_reliability_bindings");

            migrationBuilder.DropForeignKey(
                name: "fk_reliability_operating_point",
                table: "scada_reliability_bindings");

            migrationBuilder.Sql("""
                DELETE FROM scada_reliability_bindings WHERE operating_point_id IS NULL OR fault_point_id IS NULL;
                UPDATE scada_reliability_bindings AS binding SET equipment_id = point.device_id
                FROM scada_points AS point WHERE point.id = binding.operating_point_id;
                """);

            migrationBuilder.RenameColumn(
                name: "equipment_id",
                table: "scada_reliability_bindings",
                newName: "device_id");

            migrationBuilder.AlterColumn<Guid>(
                name: "operating_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                comment: "運轉狀態點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "運轉狀態點位識別碼；點位移除時清空");

            migrationBuilder.AlterColumn<Guid>(
                name: "fault_point_id",
                table: "scada_reliability_bindings",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                comment: "故障點位識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true,
                oldComment: "故障點位識別碼；點位移除時清空");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_reliability_bindings_scada_devices_device_id",
                table: "scada_reliability_bindings",
                column: "device_id",
                principalTable: "scada_devices",
                principalColumn: "id");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_reliability_bindings_scada_points_fault_point_id",
                table: "scada_reliability_bindings",
                column: "fault_point_id",
                principalTable: "scada_points",
                principalColumn: "id");

            migrationBuilder.AddForeignKey(
                name: "FK_scada_reliability_bindings_scada_points_operating_point_id",
                table: "scada_reliability_bindings",
                column: "operating_point_id",
                principalTable: "scada_points",
                principalColumn: "id");
        }
    }
}
