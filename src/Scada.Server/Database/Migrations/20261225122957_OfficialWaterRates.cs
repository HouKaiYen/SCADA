using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class OfficialWaterRates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 台水 2026/03/04 公告、北水 105/03/01 起水價（皆含稅）；只更新仍是示範金額的內建版本。
            // 台水的水源保育與回饋費改為用水費的百分比；北水補上 1001 度以上的第五段。
            migrationBuilder.Sql("""
                UPDATE scada_tariff_rates AS rate SET amount = seed.official
                FROM (VALUES
                    ('twc', 'basic.13', 17, 17.85),
                    ('twc', 'basic.20', 34, 35.7),
                    ('twc', 'basic.25', 68, 66.15),
                    ('twc', 'basic.40', 136, 196.35),
                    ('twc', 'basic.50', 272, 357),
                    ('twc', 'basic.75', 680, 963.9),
                    ('twc', 'basic.100', 1360, 1909.95),
                    ('twc', 'basic.150', 3060, 5301.45),
                    ('twc', 'levy.conservation', 0.5, 5),
                    ('tpe', 'tier3', 8.4, 8.5),
                    ('tpe', 'tier4', 9.1, 14),
                    ('tpe', 'basic.13', 10, 17),
                    ('tpe', 'basic.20', 20, 68),
                    ('tpe', 'basic.25', 40, 126),
                    ('tpe', 'basic.40', 100, 374),
                    ('tpe', 'basic.50', 200, 680),
                    ('tpe', 'basic.75', 500, 1836),
                    ('tpe', 'basic.100', 1000, 3638),
                    ('tpe', 'basic.150', 2500, 10098)
                ) AS seed (plan_id, item, demo, official)
                JOIN scada_tariff_rate_versions AS version
                    ON version.plan_id = seed.plan_id AND version.effective_from = DATE '2000-01-01'
                WHERE rate.version_id = version.id AND rate.item = seed.item AND rate.amount = seed.demo;

                INSERT INTO scada_tariff_rates (version_id, item, amount)
                SELECT id, 'tier5', 20 FROM scada_tariff_rate_versions WHERE plan_id = 'tpe'
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DELETE FROM scada_tariff_rates WHERE item = 'tier5';

                UPDATE scada_tariff_rates AS rate SET amount = seed.demo
                FROM (VALUES
                    ('twc', 'basic.13', 17, 17.85),
                    ('twc', 'basic.20', 34, 35.7),
                    ('twc', 'basic.25', 68, 66.15),
                    ('twc', 'basic.40', 136, 196.35),
                    ('twc', 'basic.50', 272, 357),
                    ('twc', 'basic.75', 680, 963.9),
                    ('twc', 'basic.100', 1360, 1909.95),
                    ('twc', 'basic.150', 3060, 5301.45),
                    ('twc', 'levy.conservation', 0.5, 5),
                    ('tpe', 'tier3', 8.4, 8.5),
                    ('tpe', 'tier4', 9.1, 14),
                    ('tpe', 'basic.13', 10, 17),
                    ('tpe', 'basic.20', 20, 68),
                    ('tpe', 'basic.25', 40, 126),
                    ('tpe', 'basic.40', 100, 374),
                    ('tpe', 'basic.50', 200, 680),
                    ('tpe', 'basic.75', 500, 1836),
                    ('tpe', 'basic.100', 1000, 3638),
                    ('tpe', 'basic.150', 2500, 10098)
                ) AS seed (plan_id, item, demo, official)
                JOIN scada_tariff_rate_versions AS version
                    ON version.plan_id = seed.plan_id AND version.effective_from = DATE '2000-01-01'
                WHERE rate.version_id = version.id AND rate.item = seed.item AND rate.amount = seed.official;
                """);
        }
    }
}
