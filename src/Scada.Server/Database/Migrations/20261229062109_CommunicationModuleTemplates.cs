using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class CommunicationModuleTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_communication_module_templates",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    protocol = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    register_block = table.Column<int>(type: "integer", nullable: true),
                    coil_block = table.Column<int>(type: "integer", nullable: true),
                    round_pause_ms = table.Column<int>(type: "integer", nullable: true),
                    addresses = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_scada_communication_module_templates", x => x.id);
                },
                comment: "自製通訊模組設定檔，含讀取設定及可移轉的通訊位址");

            migrationBuilder.CreateIndex(
                name: "ux_communication_module_templates_name",
                table: "scada_communication_module_templates",
                column: "name",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_communication_module_templates");
        }
    }
}
