using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class PointArmingAuditKind : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                comment: "要寫入的值；警報開關為 1 開啟、0 關閉",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "要寫入的值");

            migrationBuilder.AddColumn<string>(
                name: "TargetKind",
                table: "scada_equipment_control_audit",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "control",
                comment: "對象種類：control 設備控制、arming 點位警報開關");

            migrationBuilder.AddCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit",
                sql: "\"TargetKind\" IN ('control', 'arming')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_equipment_control_audit_target_kind",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "TargetKind",
                table: "scada_equipment_control_audit");

            migrationBuilder.AlterColumn<double>(
                name: "Value",
                table: "scada_equipment_control_audit",
                type: "double precision",
                nullable: false,
                comment: "要寫入的值",
                oldClrType: typeof(double),
                oldType: "double precision",
                oldComment: "要寫入的值；警報開關為 1 開啟、0 關閉");
        }
    }
}
