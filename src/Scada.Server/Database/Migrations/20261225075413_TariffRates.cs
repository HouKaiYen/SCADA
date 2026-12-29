using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class TariffRates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "scada_tariff_rate_plans",
                columns: table => new
                {
                    plan_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "計價方案代碼"),
                    revision = table.Column<int>(type: "integer", nullable: false, comment: "修訂號，偵測多人同時修改")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tariff_rate_plans", x => x.plan_id);
                },
                comment: "各計價方案費率版本的修訂號");

            migrationBuilder.CreateTable(
                name: "scada_tariff_rate_versions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, comment: "版本識別碼"),
                    plan_id = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "計價方案代碼"),
                    effective_from = table.Column<DateOnly>(type: "date", nullable: false, comment: "開始生效的日期（現場時間）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tariff_rate_versions", x => x.id);
                    table.ForeignKey(
                        name: "fk_tariff_rate_versions_plan",
                        column: x => x.plan_id,
                        principalTable: "scada_tariff_rate_plans",
                        principalColumn: "plan_id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "計價方案的費率生效版本");

            migrationBuilder.CreateTable(
                name: "scada_tariff_rates",
                columns: table => new
                {
                    version_id = table.Column<Guid>(type: "uuid", nullable: false, comment: "版本識別碼"),
                    item = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false, comment: "單價項目代碼，依方案的計價結構"),
                    amount = table.Column<decimal>(type: "numeric(12,4)", precision: 12, scale: 4, nullable: false, comment: "金額（元）")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_tariff_rates", x => new { x.version_id, x.item });
                    table.CheckConstraint("ck_tariff_rates_amount", "amount >= 0");
                    table.ForeignKey(
                        name: "fk_tariff_rates_version",
                        column: x => x.version_id,
                        principalTable: "scada_tariff_rate_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                },
                comment: "費率版本的各項單價");

            migrationBuilder.CreateIndex(
                name: "ux_tariff_rate_versions_date",
                table: "scada_tariff_rate_versions",
                columns: new[] { "plan_id", "effective_from" },
                unique: true);
            // 原前端的示範費率作為各方案的第一個版本
            migrationBuilder.Sql("""
                INSERT INTO scada_tariff_rate_plans (plan_id, revision)
                SELECT plan_id, 0 FROM unnest(ARRAY[
                    'lamp-flat', 'lamp-two', 'lamp-three', 'low-flat', 'low-two', 'high-two', 'high-three', 'twc', 'tpe'
                ]) AS plan_id;

                INSERT INTO scada_tariff_rate_versions (id, plan_id, effective_from)
                SELECT gen_random_uuid(), plan_id, DATE '2000-01-01' FROM scada_tariff_rate_plans;

                INSERT INTO scada_tariff_rates (version_id, item, amount)
                SELECT version.id, seed.item, seed.amount FROM (VALUES
                    ('lamp-flat', 'basic.summer', 0),
                    ('lamp-flat', 'basic.other', 0),
                    ('lamp-flat', 'tier1.summer', 3.16),
                    ('lamp-flat', 'tier1.other', 2.71),
                    ('lamp-flat', 'tier2.summer', 4.07),
                    ('lamp-flat', 'tier2.other', 3.41),
                    ('lamp-flat', 'tier3.summer', 5.43),
                    ('lamp-flat', 'tier3.other', 4.52),
                    ('lamp-flat', 'tier4.summer', 7.33),
                    ('lamp-flat', 'tier4.other', 6.11),
                    ('lamp-two', 'basic.summer', 75),
                    ('lamp-two', 'basic.other', 75),
                    ('lamp-two', 'peak.summer', 5.16),
                    ('lamp-two', 'peak.other', 4.93),
                    ('lamp-two', 'off.summer', 2.06),
                    ('lamp-two', 'off.other', 1.99),
                    ('lamp-three', 'basic.summer', 75),
                    ('lamp-three', 'basic.other', 75),
                    ('lamp-three', 'peak.summer', 7.13),
                    ('lamp-three', 'half.summer', 4.69),
                    ('lamp-three', 'half.other', 4.48),
                    ('lamp-three', 'off.summer', 2.06),
                    ('lamp-three', 'off.other', 1.99),
                    ('low-flat', 'basic.summer', 236.2),
                    ('low-flat', 'basic.other', 173.2),
                    ('low-flat', 'energy.summer', 4.08),
                    ('low-flat', 'energy.other', 3.85),
                    ('low-two', 'basic.summer', 236.2),
                    ('low-two', 'basic.other', 173.2),
                    ('low-two', 'peak.summer', 5.05),
                    ('low-two', 'peak.other', 4.82),
                    ('low-two', 'off.summer', 2.18),
                    ('low-two', 'off.other', 2.07),
                    ('high-two', 'basic.summer', 223.6),
                    ('high-two', 'basic.other', 166.9),
                    ('high-two', 'peak.summer', 6.75),
                    ('high-two', 'peak.other', 6.37),
                    ('high-two', 'off.summer', 2.71),
                    ('high-two', 'off.other', 2.46),
                    ('high-three', 'basic.summer', 223.6),
                    ('high-three', 'basic.other', 166.9),
                    ('high-three', 'peak.summer', 9.39),
                    ('high-three', 'half.summer', 5.85),
                    ('high-three', 'half.other', 5.47),
                    ('high-three', 'off.summer', 2.53),
                    ('high-three', 'off.other', 2.32),
                    ('twc', 'tier1', 7.35),
                    ('twc', 'tier2', 9.45),
                    ('twc', 'tier3', 11.55),
                    ('twc', 'tier4', 12.075),
                    ('twc', 'basic.13', 17),
                    ('twc', 'basic.20', 34),
                    ('twc', 'basic.25', 68),
                    ('twc', 'basic.40', 136),
                    ('twc', 'basic.50', 272),
                    ('twc', 'basic.75', 680),
                    ('twc', 'basic.100', 1360),
                    ('twc', 'basic.150', 3060),
                    ('twc', 'levy.conservation', 0.5),
                    ('twc', 'levy.sewage', 5),
                    ('tpe', 'tier1', 5),
                    ('tpe', 'tier2', 6.7),
                    ('tpe', 'tier3', 8.4),
                    ('tpe', 'tier4', 9.1),
                    ('tpe', 'basic.13', 10),
                    ('tpe', 'basic.20', 20),
                    ('tpe', 'basic.25', 40),
                    ('tpe', 'basic.40', 100),
                    ('tpe', 'basic.50', 200),
                    ('tpe', 'basic.75', 500),
                    ('tpe', 'basic.100', 1000),
                    ('tpe', 'basic.150', 2500),
                    ('tpe', 'levy.conservation', 0.5),
                    ('tpe', 'levy.sewage', 5)
                ) AS seed (plan_id, item, amount)
                JOIN scada_tariff_rate_versions AS version ON version.plan_id = seed.plan_id;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "scada_tariff_rates");

            migrationBuilder.DropTable(
                name: "scada_tariff_rate_versions");

            migrationBuilder.DropTable(
                name: "scada_tariff_rate_plans");
        }
    }
}
