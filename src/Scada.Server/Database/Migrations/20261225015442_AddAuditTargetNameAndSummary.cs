using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddAuditTargetNameAndSummary : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Summary",
                table: "scada_audit_events",
                type: "character varying(512)",
                maxLength: 512,
                nullable: true,
                comment: "變更摘要，例如排程時間由幾點改成幾點；沒有時為空值");

            migrationBuilder.AddColumn<string>(
                name: "TargetName",
                table: "scada_audit_events",
                type: "character varying(256)",
                maxLength: 256,
                nullable: true,
                comment: "操作當時的對象名稱，只在對象已刪除時顯示；較早的紀錄為空值");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Summary",
                table: "scada_audit_events");

            migrationBuilder.DropColumn(
                name: "TargetName",
                table: "scada_audit_events");
        }
    }
}
