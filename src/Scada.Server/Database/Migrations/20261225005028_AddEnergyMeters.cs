using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddEnergyMeters : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_meters",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型：electric 電表、water 水表"),
                    module_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "工程區為此表選用的通訊模組；未選擇為空"),
                    custom_items = table.Column<bool>(type: "boolean", nullable: false, comment: "是否自選量測項目；否則為全部項目"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meters", x => x.equipment_id);
                    table.CheckConstraint("ck_meters_kind", "kind IN ('electric', 'water')");
                    table.ForeignKey(
                        name: "fk_meters_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meters_module",
                        column: x => x.module_id,
                        principalTable: "scada_devices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                },
                comment: "水電表設定");

            migrationBuilder.CreateTable(
                name: "scada_virtual_meters",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "虛擬電表識別碼"),
                    name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false, comment: "名稱，不可重複"),
                    show_power = table.Column<bool>(type: "boolean", nullable: false, comment: "卡片是否顯示功率"),
                    show_energy = table.Column<bool>(type: "boolean", nullable: false, comment: "卡片是否顯示累計電量"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_virtual_meters", x => x.id);
                    table.CheckConstraint("ck_virtual_meters_items", "show_power OR show_energy");
                    table.CheckConstraint("ck_virtual_meters_name", "length(trim(name)) > 0");
                },
                comment: "虛擬電表");

            migrationBuilder.CreateTable(
                name: "scada_meter_items",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    usage = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "用途：measure 設備與點位勾選的項目、display 卡片自選顯示項目"),
                    item = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "量測項目代碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_items", x => new { x.equipment_id, x.usage, x.item });
                    table.CheckConstraint("ck_meter_items_usage", "usage IN ('measure', 'display')");
                    table.ForeignKey(
                        name: "fk_meter_items_meter",
                        column: x => x.equipment_id,
                        principalTable: "scada_meters",
                        principalColumn: "equipment_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "水電表勾選的量測項目與卡片顯示項目");

            migrationBuilder.CreateTable(
                name: "scada_meter_points",
                columns: table => new
                {
                    point_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備點位識別碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    item = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "量測項目代碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_points", x => x.point_id);
                    table.ForeignKey(
                        name: "fk_meter_points_meter",
                        column: x => x.equipment_id,
                        principalTable: "scada_meters",
                        principalColumn: "equipment_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meter_points_point",
                        column: x => x.point_id,
                        principalTable: "scada_equipment_points",
                        principalColumn: "point_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "水電表點位對應的量測項目");

            migrationBuilder.CreateTable(
                name: "scada_virtual_meter_members",
                columns: table => new
                {
                    virtual_meter_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "虛擬電表識別碼"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "實體電表的設備識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_virtual_meter_members", x => new { x.virtual_meter_id, x.equipment_id });
                    table.ForeignKey(
                        name: "fk_virtual_meter_members_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_virtual_meter_members_meter",
                        column: x => x.virtual_meter_id,
                        principalTable: "scada_virtual_meters",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "虛擬電表包含的實體電表");

            migrationBuilder.CreateIndex(
                name: "ux_meter_points_item",
                table: "scada_meter_points",
                columns: new[] { "equipment_id", "item" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_virtual_meters_name",
                table: "scada_virtual_meters",
                column: "name",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_meter_items");

            migrationBuilder.DropTable(
                name: "scada_meter_points");

            migrationBuilder.DropTable(
                name: "scada_virtual_meter_members");

            migrationBuilder.DropTable(
                name: "scada_meters");

            migrationBuilder.DropTable(
                name: "scada_virtual_meters");
        }
    }
}
