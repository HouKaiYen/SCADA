using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddDemandShedding : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_settings",
                columns: table => new
                {
                    id = table.Column<short>(type: "smallint", nullable: false, comment: "固定為 1"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改"),
                    enabled = table.Column<bool>(type: "boolean", nullable: false, comment: "是否啟用實際卸載與復歸"),
                    stage_count = table.Column<int>(type: "integer", nullable: false, comment: "使用的階段數（2 或 3）"),
                    source_equipment_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "需量來源的實體電表設備"),
                    source_virtual_meter_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "需量來源的虛擬電表"),
                    contract_kw = table.Column<double>(type: "double precision", nullable: true, comment: "契約容量（kW）"),
                    threshold_kw = table.Column<double>(type: "double precision", nullable: true, comment: "共用卸載門檻（kW）"),
                    delay_sec = table.Column<int>(type: "integer", nullable: true, comment: "共用卸載延遲（秒）"),
                    restore_below_kw = table.Column<double>(type: "double precision", nullable: true, comment: "共用復歸值（kW）"),
                    restore_delay_sec = table.Column<int>(type: "integer", nullable: true, comment: "共用復歸延遲（秒）"),
                    needs_review = table.Column<bool>(type: "boolean", nullable: false, comment: "由舊版設定遷移，待工程人員確認")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_settings", x => x.id);
                    table.CheckConstraint("ck_demand_shedding_settings_single", "id = 1");
                    table.CheckConstraint("ck_demand_shedding_settings_source", "source_equipment_id IS NULL OR source_virtual_meter_id IS NULL");
                    table.CheckConstraint("ck_demand_shedding_settings_stage_count", "stage_count IN (2, 3)");
                    table.ForeignKey(
                        name: "fk_demand_shedding_settings_equipment",
                        column: x => x.source_equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_demand_shedding_settings_virtual_meter",
                        column: x => x.source_virtual_meter_id,
                        principalTable: "scada_virtual_meters",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                },
                comment: "需量卸載的全案場共用設定，只有一列");

            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_stages",
                columns: table => new
                {
                    stage = table.Column<int>(type: "integer", nullable: false, comment: "階段編號（由 1 起算）"),
                    estimated_kw = table.Column<double>(type: "double precision", nullable: true, comment: "這個階段卸載後預估降低的需量（kW）"),
                    alarm_level = table.Column<string>(type: "text", nullable: false, comment: "卸載時產生的警報等級"),
                    alarm_text = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false, comment: "卸載時產生的警報文字")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_stages", x => x.stage);
                    table.CheckConstraint("ck_demand_shedding_stages_level", "alarm_level IN ('提示', '一般', '重大')");
                    table.CheckConstraint("ck_demand_shedding_stages_stage", "stage BETWEEN 1 AND 3");
                },
                comment: "需量卸載各階段的設定；改為較少階段時保留未使用的階段");

            migrationBuilder.CreateTable(
                name: "scada_demand_shedding_devices",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    stage = table.Column<int>(type: "integer", nullable: false, comment: "所屬階段"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "階段內的顯示順序")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_demand_shedding_devices", x => x.equipment_id);
                    table.ForeignKey(
                        name: "fk_demand_shedding_devices_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_demand_shedding_devices_stage",
                        column: x => x.stage,
                        principalTable: "scada_demand_shedding_stages",
                        principalColumn: "stage",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "各階段卸載的設備；一台設備只屬於一個階段");

            // 舊版整包 JSON：以第 1 階段的門檻與延遲作為共用值；缺契約容量與來源電表，一律停用並待工程人員確認。
            // 已不存在的設備不帶入；同一設備在多個階段時留在最前面的階段。歷史批次不動。
            migrationBuilder.Sql("""
                INSERT INTO scada_demand_shedding_settings
                    (id, revision, enabled, stage_count, delay_sec, threshold_kw, restore_below_kw, restore_delay_sec, needs_review)
                SELECT 1, 1, false, CASE WHEN jsonb_array_length(configuration->'Stages') = 2 THEN 2 ELSE 3 END,
                    (configuration->'Stages'->0->>'DelaySeconds')::integer,
                    (configuration->'Stages'->0->>'ShedAbove')::double precision,
                    (configuration->'Stages'->0->>'RestoreAtOrBelow')::double precision,
                    (configuration->'Stages'->0->>'DelaySeconds')::integer, true
                FROM scada_demand_configuration
                WHERE jsonb_array_length(configuration->'Stages') > 0;

                INSERT INTO scada_demand_shedding_stages (stage, alarm_level, alarm_text)
                SELECT old.number, (ARRAY['提示', '一般', '重大'])[old.number], '需量卸載：第 ' || old.number || ' 階段已卸載'
                FROM scada_demand_configuration
                CROSS JOIN LATERAL jsonb_array_elements(configuration->'Stages') WITH ORDINALITY AS old(stage, number)
                WHERE old.number <= 3;

                INSERT INTO scada_demand_shedding_devices (equipment_id, stage, position)
                SELECT DISTINCT ON (equipment.id) equipment.id, old.number, device.number - 1
                FROM scada_demand_configuration
                CROSS JOIN LATERAL jsonb_array_elements(configuration->'Stages') WITH ORDINALITY AS old(stage, number)
                CROSS JOIN LATERAL jsonb_array_elements_text(old.stage->'Devices') WITH ORDINALITY AS device(id, number)
                JOIN scada_equipment AS equipment ON equipment.id = device.id::uuid
                WHERE old.number <= 3
                ORDER BY equipment.id, old.number;

                DROP TABLE scada_demand_configuration;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_demand_shedding_devices");

            migrationBuilder.DropTable(
                name: "scada_demand_shedding_settings");

            migrationBuilder.DropTable(
                name: "scada_demand_shedding_stages");

            migrationBuilder.Sql("""
                CREATE TABLE scada_demand_configuration (
                    singleton boolean PRIMARY KEY CHECK (singleton),
                    configuration jsonb NOT NULL
                )
                """);
        }
    }
}
