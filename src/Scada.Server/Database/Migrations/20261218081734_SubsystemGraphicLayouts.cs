using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class SubsystemGraphicLayouts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "media_type",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true,
                comment: "背景圖檔格式，例如 image/png；子系統頁面沒有背景",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldComment: "背景圖檔格式，例如 image/png");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容：舊圖控為點位標記陣列；子系統頁面為 {positions 設備位置, lights 燈具}",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容（標記位置等）");

            migrationBuilder.AlterColumn<byte[]>(
                name: "background",
                table: "scada_graphic_pages",
                type: "bytea",
                nullable: true,
                comment: "背景圖檔內容；子系統頁面沒有背景，平面圖取自案場配置",
                oldClrType: typeof(byte[]),
                oldType: "bytea",
                oldComment: "背景圖檔內容");

            migrationBuilder.CreateTable(
                name: "scada_graphic_settings",
                columns: table => new
                {
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "子系統代碼"),
                    marker_size = table.Column<int>(type: "integer", nullable: false, comment: "標記基準大小（像素），套用到該子系統所有頁面"),
                    show_labels = table.Column<bool>(type: "boolean", nullable: false, comment: "標記下方是否顯示設備名稱"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_graphic_settings", x => x.subsystem_id);
                    table.CheckConstraint("ck_graphic_settings_marker_size", "marker_size BETWEEN 20 AND 200");
                    table.ForeignKey(
                        name: "fk_graphic_settings_subsystem",
                        column: x => x.subsystem_id,
                        principalTable: "site_subsystems",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "子系統的圖控設定；沒有資料列時使用預設值");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_graphic_settings");

            migrationBuilder.AlterColumn<string>(
                name: "media_type",
                table: "scada_graphic_pages",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "",
                comment: "背景圖檔格式，例如 image/png",
                oldClrType: typeof(string),
                oldType: "character varying(32)",
                oldMaxLength: 32,
                oldNullable: true,
                oldComment: "背景圖檔格式，例如 image/png；子系統頁面沒有背景");

            migrationBuilder.AlterColumn<string>(
                name: "layout",
                table: "scada_graphic_pages",
                type: "jsonb",
                nullable: false,
                comment: "版面內容（標記位置等）",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "版面內容：舊圖控為點位標記陣列；子系統頁面為 {positions 設備位置, lights 燈具}");

            migrationBuilder.AlterColumn<byte[]>(
                name: "background",
                table: "scada_graphic_pages",
                type: "bytea",
                nullable: false,
                defaultValue: new byte[0],
                comment: "背景圖檔內容",
                oldClrType: typeof(byte[]),
                oldType: "bytea",
                oldNullable: true,
                oldComment: "背景圖檔內容；子系統頁面沒有背景，平面圖取自案場配置");
        }
    }
}
