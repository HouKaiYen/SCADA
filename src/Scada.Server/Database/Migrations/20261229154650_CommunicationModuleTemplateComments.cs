using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class CommunicationModuleTemplateComments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropPrimaryKey(
                name: "PK_scada_communication_module_templates",
                table: "scada_communication_module_templates");

            migrationBuilder.AlterColumn<int>(
                name: "round_pause_ms",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                comment: "每輪讀取完成後的間隔（毫秒）；Modbus 為空",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<int>(
                name: "revision",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: false,
                comment: "修訂號，儲存時比對以偵測多人同時修改",
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AlterColumn<int>(
                name: "register_block",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                comment: "一次最多讀取的暫存器數；BACnet 為空",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "protocol",
                table: "scada_communication_module_templates",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                comment: "協定：modbus 或 bacnet",
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8);

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_communication_module_templates",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                comment: "設定檔名稱，不可重複",
                oldClrType: typeof(string),
                oldType: "character varying(100)",
                oldMaxLength: 100);

            migrationBuilder.AlterColumn<int>(
                name: "coil_block",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                comment: "一次最多讀取的線圈與接點數；BACnet 為空",
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "addresses",
                table: "scada_communication_module_templates",
                type: "jsonb",
                nullable: false,
                comment: "通訊位址清單：區域、位址（BACnet 為物件編號）與備註",
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_communication_module_templates",
                type: "uuid",
                nullable: false,
                comment: "設定檔識別碼",
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddPrimaryKey(
                name: "pk_communication_module_templates",
                table: "scada_communication_module_templates",
                column: "id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropPrimaryKey(
                name: "pk_communication_module_templates",
                table: "scada_communication_module_templates");

            migrationBuilder.AlterColumn<int>(
                name: "round_pause_ms",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "每輪讀取完成後的間隔（毫秒）；Modbus 為空");

            migrationBuilder.AlterColumn<int>(
                name: "revision",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldComment: "修訂號，儲存時比對以偵測多人同時修改");

            migrationBuilder.AlterColumn<int>(
                name: "register_block",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "一次最多讀取的暫存器數；BACnet 為空");

            migrationBuilder.AlterColumn<string>(
                name: "protocol",
                table: "scada_communication_module_templates",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(8)",
                oldMaxLength: 8,
                oldComment: "協定：modbus 或 bacnet");

            migrationBuilder.AlterColumn<string>(
                name: "name",
                table: "scada_communication_module_templates",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(100)",
                oldMaxLength: 100,
                oldComment: "設定檔名稱，不可重複");

            migrationBuilder.AlterColumn<int>(
                name: "coil_block",
                table: "scada_communication_module_templates",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true,
                oldComment: "一次最多讀取的線圈與接點數；BACnet 為空");

            migrationBuilder.AlterColumn<string>(
                name: "addresses",
                table: "scada_communication_module_templates",
                type: "jsonb",
                nullable: false,
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldComment: "通訊位址清單：區域、位址（BACnet 為物件編號）與備註");

            migrationBuilder.AlterColumn<Guid>(
                name: "id",
                table: "scada_communication_module_templates",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldComment: "設定檔識別碼");

            migrationBuilder.AddPrimaryKey(
                name: "PK_scada_communication_module_templates",
                table: "scada_communication_module_templates",
                column: "id");
        }
    }
}
