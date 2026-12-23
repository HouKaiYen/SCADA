using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AuditSourceIpAndUserAgent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SourceIp",
                table: "scada_audit_events",
                type: "character varying(45)",
                maxLength: 45,
                nullable: true,
                comment: "來源 IP，取自連線的遠端位址，不採信 X-Forwarded-For；伺服器自身寫入的紀錄為空");

            migrationBuilder.AddColumn<string>(
                name: "UserAgent",
                table: "scada_audit_events",
                type: "character varying(512)",
                maxLength: 512,
                nullable: true,
                comment: "瀏覽器資訊（User-Agent），最多 512 字元；伺服器自身寫入的紀錄為空");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SourceIp",
                table: "scada_audit_events");

            migrationBuilder.DropColumn(
                name: "UserAgent",
                table: "scada_audit_events");
        }
    }
}
