using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class AddEnergySettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_meter_card_orders",
                columns: table => new
                {
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_card_orders", x => x.kind);
                },
                comment: "水電表卡片排列順序的版本");

            migrationBuilder.CreateTable(
                name: "scada_meter_comparisons",
                columns: table => new
                {
                    username = table.Column<string>(type: "text", nullable: false, comment: "帳號名稱"),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型"),
                    total_equipment_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "總表為實體表時的設備"),
                    total_virtual_meter_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "總表為虛擬電表時的識別碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_comparisons", x => new { x.username, x.kind });
                    table.CheckConstraint("ck_meter_comparisons_kind", "kind IN ('electric', 'water')");
                    table.CheckConstraint("ck_meter_comparisons_total", "total_equipment_id IS NULL OR total_virtual_meter_id IS NULL");
                    table.ForeignKey(
                        name: "fk_meter_comparisons_account",
                        column: x => x.username,
                        principalTable: "scada_accounts",
                        principalColumn: "username",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meter_comparisons_total_equipment",
                        column: x => x.total_equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_meter_comparisons_total_virtual_meter",
                        column: x => x.total_virtual_meter_id,
                        principalTable: "scada_virtual_meters",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                },
                comment: "使用者的能源分析比較設定");

            migrationBuilder.CreateTable(
                name: "scada_meter_sampling_defaults",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false, comment: "固定為 1"),
                    period_sec = table.Column<int>(type: "integer", nullable: false, comment: "預設儲存週期（秒）"),
                    change_by = table.Column<double>(type: "double precision", nullable: false, comment: "預設數值變化門檻；0 為不依變化儲存"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_sampling_defaults", x => x.id);
                    table.CheckConstraint("ck_meter_sampling_defaults_single", "id = 1");
                    table.CheckConstraint("ck_meter_sampling_defaults_values", "period_sec BETWEEN 5 AND 86400 AND change_by >= 0");
                },
                comment: "水電表歷史儲存的案場預設（單一列）");

            migrationBuilder.CreateTable(
                name: "scada_tariff_settings",
                columns: table => new
                {
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型：electric 電表、water 水表"),
                    billing_equipment_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "計費的實體表；未指定為空"),
                    billing_virtual_meter_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "計費的虛擬電表；未指定為空"),
                    caliber = table.Column<int>(type: "integer", nullable: true, comment: "水表口徑（mm）；電表為空"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tariff_settings", x => x.kind);
                    table.CheckConstraint("ck_tariff_settings_billing", "billing_equipment_id IS NULL OR billing_virtual_meter_id IS NULL");
                    table.CheckConstraint("ck_tariff_settings_caliber", "(kind = 'water') = (caliber IS NOT NULL)");
                    table.CheckConstraint("ck_tariff_settings_kind", "kind IN ('electric', 'water')");
                    table.ForeignKey(
                        name: "fk_tariff_settings_equipment",
                        column: x => x.billing_equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_tariff_settings_virtual_meter",
                        column: x => x.billing_virtual_meter_id,
                        principalTable: "scada_virtual_meters",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                },
                comment: "電表與水表的計費設定");

            migrationBuilder.CreateTable(
                name: "scada_meter_card_positions",
                columns: table => new
                {
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "設備識別碼"),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "排列位置，由 0 起")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_card_positions", x => x.equipment_id);
                    table.ForeignKey(
                        name: "fk_meter_card_positions_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meter_card_positions_order",
                        column: x => x.kind,
                        principalTable: "scada_meter_card_orders",
                        principalColumn: "kind",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "水電表卡片的排列位置");

            migrationBuilder.CreateTable(
                name: "scada_meter_comparison_subjects",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false, comment: "流水號")
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    username = table.Column<string>(type: "text", nullable: false, comment: "帳號名稱"),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型"),
                    position = table.Column<int>(type: "integer", nullable: false, comment: "勾選清單中的順序"),
                    equipment_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "實體表的設備；虛擬電表時為空"),
                    virtual_meter_id = table.Column<Guid>(type: "uuid", nullable: true, comment: "虛擬電表；實體表時為空")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_meter_comparison_subjects", x => x.id);
                    table.CheckConstraint("ck_meter_comparison_subjects_target", "(equipment_id IS NULL) <> (virtual_meter_id IS NULL)");
                    table.ForeignKey(
                        name: "fk_meter_comparison_subjects_comparison",
                        columns: x => new { x.username, x.kind },
                        principalTable: "scada_meter_comparisons",
                        principalColumns: new[] { "username", "kind" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meter_comparison_subjects_equipment",
                        column: x => x.equipment_id,
                        principalTable: "scada_equipment",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_meter_comparison_subjects_virtual_meter",
                        column: x => x.virtual_meter_id,
                        principalTable: "scada_virtual_meters",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "使用者勾選的比較對象");

            migrationBuilder.CreateTable(
                name: "scada_tariff_shown_plans",
                columns: table => new
                {
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false, comment: "表的類型"),
                    plan_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "計價方案代碼")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tariff_shown_plans", x => new { x.kind, x.plan_id });
                    table.ForeignKey(
                        name: "fk_tariff_shown_plans_settings",
                        column: x => x.kind,
                        principalTable: "scada_tariff_settings",
                        principalColumn: "kind",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "要在能源管理顯示的計價方案");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_meter_card_positions");

            migrationBuilder.DropTable(
                name: "scada_meter_comparison_subjects");

            migrationBuilder.DropTable(
                name: "scada_meter_sampling_defaults");

            migrationBuilder.DropTable(
                name: "scada_tariff_shown_plans");

            migrationBuilder.DropTable(
                name: "scada_meter_card_orders");

            migrationBuilder.DropTable(
                name: "scada_meter_comparisons");

            migrationBuilder.DropTable(
                name: "scada_tariff_settings");
        }
    }
}
