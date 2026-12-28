using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class DeviceTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "template_name",
                table: "scada_modbus_devices",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true,
                comment: "建立模組時選用的設備設定檔型號名稱；未使用為空，設定檔之後改名或刪除不影響");

            migrationBuilder.CreateTable(
                name: "scada_device_templates",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設定檔識別碼"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，儲存時比對以偵測多人同時修改"),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false, comment: "型號名稱，不可重複"),
                    protocol = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false, comment: "協定：modbus 或 bacnet"),
                    subsystem_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "建立設備時所屬的子系統代碼；子系統不需已啟用"),
                    meter_kind = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true, comment: "能源管理的表類型：electric 電表、water 水表；其他子系統為空"),
                    loops = table.Column<int>(type: "integer", nullable: false, comment: "最多迴路數（1–64）"),
                    loop_stride = table.Column<int>(type: "integer", nullable: false, comment: "相鄰迴路的位址間距（BACnet 為物件編號間距）"),
                    register_block = table.Column<int>(type: "integer", nullable: false, comment: "一次最多讀取的暫存器數（1–125）"),
                    coil_block = table.Column<int>(type: "integer", nullable: false, comment: "一次最多讀取的線圈與接點數（1–2000）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_templates", x => x.id);
                    table.CheckConstraint("ck_device_templates_meter_kind", "meter_kind IN ('electric', 'water')");
                    table.CheckConstraint("ck_device_templates_protocol", "protocol IN ('modbus', 'bacnet')");
                },
                comment: "自製的設備設定檔：一種型號的迴路規則與讀取數量；內建的設定檔不在此表");

            migrationBuilder.CreateTable(
                name: "scada_device_template_points",
                columns: table => new
                {
                    template_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "所屬設定檔"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "在點位表中的順序，由 0 開始"),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false, comment: "點位名稱"),
                    area = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, comment: "Modbus 區段（例如 holdingRegister）或 BACnet 物件類型（例如 analogInput）"),
                    address = table.Column<int>(type: "integer", nullable: false, comment: "第 1 迴路的協定位址，由 0 開始；BACnet 為物件編號"),
                    format = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true, comment: "暫存器的資料型別，例如 uint16、float32；空值為 uint16"),
                    low_word_first = table.Column<bool>(type: "boolean", nullable: false, comment: "低字組在前（Word swap）：多個暫存器時低位字在前，16 位元不適用"),
                    swap_bytes = table.Column<bool>(type: "boolean", nullable: false, comment: "位元組交換（Byte swap）：每個暫存器的高低位元組對調"),
                    decimals = table.Column<int>(type: "integer", nullable: true, comment: "小數位數；空值為 0"),
                    unit = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "單位"),
                    meter_item = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true, comment: "能源管理的表：此點位代表的量測項目；其他為空"),
                    writable = table.Column<bool>(type: "boolean", nullable: false, comment: "建立的點位可否控制")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_template_points", x => new { x.template_id, x.position });
                    table.ForeignKey(
                        name: "fk_device_template_points_template",
                        column: x => x.template_id,
                        principalTable: "scada_device_templates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "設備設定檔第 1 迴路的點位");

            migrationBuilder.CreateIndex(
                name: "ux_device_templates_name",
                table: "scada_device_templates",
                column: "name",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_device_template_points");

            migrationBuilder.DropTable(
                name: "scada_device_templates");

            migrationBuilder.DropColumn(
                name: "template_name",
                table: "scada_modbus_devices");
        }
    }
}
