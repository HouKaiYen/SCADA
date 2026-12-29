using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class DeviceTemplatePointSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "settings",
                table: "scada_device_template_points",
                type: "jsonb",
                nullable: true,
                comment: "由現有設備帶入的其他設定：解碼方式、狀態文字、警報、歷史儲存等；沒有時為空");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "settings",
                table: "scada_device_template_points");
        }
    }
}
