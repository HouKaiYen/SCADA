using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class ControlHistoryColumns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "OverriddenById",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: true,
                comment: "之後覆蓋本指令的指令識別碼；未被覆蓋為空");

            migrationBuilder.AddColumn<string>(
                name: "Reason",
                table: "scada_equipment_control_audit",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時");

            migrationBuilder.AddColumn<Guid>(
                name: "ScheduleId",
                table: "scada_equipment_control_audit",
                type: "uuid",
                nullable: true,
                comment: "送出指令的排程識別碼；非排程指令為空");

            migrationBuilder.AddColumn<string>(
                name: "SourceName",
                table: "scada_equipment_control_audit",
                type: "text",
                nullable: true,
                comment: "來源名稱：手動為操作帳號，排程為排程名稱，連動為規則名稱");

            migrationBuilder.CreateIndex(
                name: "IX_scada_equipment_control_audit_PointId_TargetKind_AcceptedAt",
                table: "scada_equipment_control_audit",
                columns: new[] { "PointId", "TargetKind", "AcceptedAt" },
                descending: new[] { false, false, true });

            migrationBuilder.CreateIndex(
                name: "IX_scada_equipment_control_audit_ScheduleId",
                table: "scada_equipment_control_audit",
                column: "ScheduleId");

            // 既有排程略過原因原本記於回饋欄
            migrationBuilder.Sql("""
                UPDATE scada_equipment_control_audit SET "Reason" = "Feedback", "Feedback" = NULL
                WHERE "Outcome" = 'skipped' AND "Feedback" IN ('holiday', 'invalidTarget');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE scada_equipment_control_audit SET "Feedback" = "Reason"
                WHERE "Outcome" = 'skipped' AND "Reason" IN ('holiday', 'invalidTarget');
                """);

            migrationBuilder.DropIndex(
                name: "IX_scada_equipment_control_audit_PointId_TargetKind_AcceptedAt",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropIndex(
                name: "IX_scada_equipment_control_audit_ScheduleId",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "OverriddenById",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "Reason",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "ScheduleId",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropColumn(
                name: "SourceName",
                table: "scada_equipment_control_audit");
        }
    }
}
