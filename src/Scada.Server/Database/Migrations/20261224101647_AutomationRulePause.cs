using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AutomationRulePause : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PausedReason",
                table: "scada_equipment_interlock_rules",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true,
                comment: "震盪保護自動暫停的原因；未暫停或已重新啟用時為空");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PausedReason",
                table: "scada_equipment_interlock_rules");
        }
    }
}
