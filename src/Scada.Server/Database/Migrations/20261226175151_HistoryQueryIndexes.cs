using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class HistoryQueryIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_scada_equipment_control_audit_AcceptedAt_Id",
                table: "scada_equipment_control_audit",
                columns: new[] { "AcceptedAt", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_scada_equipment_control_audit_OverriddenById",
                table: "scada_equipment_control_audit",
                column: "OverriddenById",
                filter: "\"OverriddenById\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_scada_alarm_events_open",
                table: "scada_alarm_events",
                column: "raised_at",
                filter: "recovered_at IS NULL OR acknowledged_at IS NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_scada_equipment_control_audit_AcceptedAt_Id",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropIndex(
                name: "IX_scada_equipment_control_audit_OverriddenById",
                table: "scada_equipment_control_audit");

            migrationBuilder.DropIndex(
                name: "ix_scada_alarm_events_open",
                table: "scada_alarm_events");
        }
    }
}
