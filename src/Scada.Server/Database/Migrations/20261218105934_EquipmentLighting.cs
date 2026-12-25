using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentLighting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_equipment_lighting",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    switch_point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "開關控制點位：可控制的數位點位；須為同設備的點位，空值為沒有開關"),
                    dimmer_mode = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true, comment: "調光方式：stepless 無段（滑桿）、steps 按鍵（檔位）；空值為沒有調光"),
                    dimmer_point_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "調光點位：可控制的點位；須為同設備的點位，空值為尚未綁定位址"),
                    dimmer_min = table.Column<double>(type: "double precision", nullable: true, comment: "無段調光的最小值；按鍵調光為空"),
                    dimmer_max = table.Column<double>(type: "double precision", nullable: true, comment: "無段調光的最大值；須大於最小值，按鍵調光為空")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_lighting", x => x.equipment_id);
                    table.CheckConstraint("ck_equipment_lighting_mode", "dimmer_mode IN ('stepless', 'steps')");
                    table.CheckConstraint("ck_equipment_lighting_range", "dimmer_mode IS DISTINCT FROM 'stepless' OR (dimmer_min IS NOT NULL AND dimmer_max IS NOT NULL AND dimmer_min < dimmer_max)");
                    table.ForeignKey(
                        name: "fk_equipment_lighting_dimmer",
                        columns: x => new { x.equipment_id, x.dimmer_point_id },
                        principalTable: "scada_equipment_points",
                        principalColumns: new[] { "equipment_id", "point_id" });
                    table.ForeignKey(
                        name: "fk_equipment_lighting_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_equipment_lighting_switch",
                        columns: x => new { x.equipment_id, x.switch_point_id },
                        principalTable: "scada_equipment_points",
                        principalColumns: new[] { "equipment_id", "point_id" });
                },
                comment: "照明設備的功能格綁定（開關控制與調光）；沒有資料列代表沒有設定，狀態顯示沿用設備的運轉狀態點位");

            migrationBuilder.CreateTable(
                name: "scada_equipment_dimmer_steps",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    step_order = table.Column<int>(type: "integer", nullable: false, comment: "檔位的顯示順序，由左到右，0 起算"),
                    name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false, comment: "檔位名稱，顯示在按鈕上；空白時顯示寫入的值"),
                    value = table.Column<double>(type: "double precision", nullable: false, comment: "按下此檔位時寫入調光點位的值；同設備內不可重複")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_equipment_dimmer_steps", x => new { x.equipment_id, x.step_order });
                    table.CheckConstraint("ck_equipment_dimmer_steps_order", "step_order >= 0");
                    table.ForeignKey(
                        name: "fk_equipment_dimmer_steps_lighting",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment_lighting",
                        principalColumn: "equipment_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "按鍵調光的檔位；每個檔位有名稱與按下時寫入的值");

            migrationBuilder.CreateIndex(
                name: "ux_equipment_dimmer_steps_value",
                table: "scada_equipment_dimmer_steps",
                columns: new[] { "equipment_id", "value" },
                unique: true);

            // EF Core 無法描述的約束：刪除點位時只清空開關、調光點位欄位（保留 equipment_id），需 PostgreSQL 15 以上的 SET NULL (欄位)
            migrationBuilder.Sql("""
                ALTER TABLE scada_equipment_lighting DROP CONSTRAINT fk_equipment_lighting_switch,
                    ADD CONSTRAINT fk_equipment_lighting_switch FOREIGN KEY (equipment_id, switch_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (switch_point_id);
                ALTER TABLE scada_equipment_lighting DROP CONSTRAINT fk_equipment_lighting_dimmer,
                    ADD CONSTRAINT fk_equipment_lighting_dimmer FOREIGN KEY (equipment_id, dimmer_point_id)
                    REFERENCES scada_equipment_points (equipment_id, point_id) ON DELETE SET NULL (dimmer_point_id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_equipment_dimmer_steps");

            migrationBuilder.DropTable(
                name: "scada_equipment_lighting");
        }
    }
}
