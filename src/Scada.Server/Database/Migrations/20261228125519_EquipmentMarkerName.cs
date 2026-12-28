using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentMarkerName : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "show_marker_name",
                table: "scada_equipment",
                type: "boolean",
                nullable: false,
                defaultValue: false,
                comment: "在平面圖標記下方顯示設備名稱");

            migrationBuilder.Sql("""
                UPDATE scada_equipment AS equipment
                SET show_marker_name = true
                FROM scada_graphic_settings AS settings
                WHERE equipment.subsystem_id = settings.subsystem_id AND settings.show_labels;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "show_marker_name",
                table: "scada_equipment");
        }
    }
}
