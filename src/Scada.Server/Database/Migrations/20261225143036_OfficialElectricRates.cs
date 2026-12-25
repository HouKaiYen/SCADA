using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scada.Server.Database.Migrations
{
    /// <inheritdoc />
    public partial class OfficialElectricRates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 台電各類電價表（114/10/01 起實施，含稅）；只更新仍是示範金額的內建版本，並補上新增的方案與單價項目。
            migrationBuilder.Sql("""
                UPDATE scada_tariff_rates AS rate SET amount = seed.official
                FROM (VALUES
                    ('lamp-flat', 'tier1.summer', 3.16, 2.71),
                    ('lamp-flat', 'tier1.other', 2.71, 2.28),
                    ('lamp-flat', 'tier2.summer', 4.07, 3.76),
                    ('lamp-flat', 'tier2.other', 3.41, 3.1),
                    ('lamp-flat', 'tier3.summer', 5.43, 4.46),
                    ('lamp-flat', 'tier3.other', 4.52, 3.61),
                    ('lamp-flat', 'tier4.summer', 7.33, 7.08),
                    ('lamp-flat', 'tier4.other', 6.11, 5.56),
                    ('low-flat', 'energy.other', 3.85, 3.87),
                    ('low-two', 'peak.summer', 5.05, 5.54),
                    ('low-two', 'peak.other', 4.82, 5.39),
                    ('low-two', 'off.summer', 2.18, 2.27),
                    ('low-two', 'off.other', 2.07, 2.15)
                ) AS seed (plan_id, item, demo, official)
                JOIN scada_tariff_rate_versions AS version
                    ON version.plan_id = seed.plan_id AND version.effective_from = DATE '2000-01-01'
                WHERE rate.version_id = version.id AND rate.item = seed.item AND rate.amount = seed.demo;

                INSERT INTO scada_tariff_rate_plans (plan_id, revision)
                SELECT plan_id, 0 FROM unnest(ARRAY['lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three']) AS plan_id
                ON CONFLICT DO NOTHING;

                INSERT INTO scada_tariff_rate_versions (id, plan_id, effective_from)
                SELECT gen_random_uuid(), plan_id, DATE '2000-01-01'
                FROM unnest(ARRAY['lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three']) AS plan_id
                ON CONFLICT DO NOTHING;

                INSERT INTO scada_tariff_rates (version_id, item, amount)
                SELECT version.id, seed.item, seed.amount FROM (VALUES
                    ('lamp-home', 'tier1.summer', 1.78),
                    ('lamp-home', 'tier1.other', 1.78),
                    ('lamp-home', 'tier2.summer', 2.55),
                    ('lamp-home', 'tier2.other', 2.26),
                    ('lamp-home', 'tier3.summer', 3.8),
                    ('lamp-home', 'tier3.other', 3.13),
                    ('lamp-home', 'tier4.summer', 5.14),
                    ('lamp-home', 'tier4.other', 4.24),
                    ('lamp-home', 'tier5.summer', 6.44),
                    ('lamp-home', 'tier5.other', 5.27),
                    ('lamp-home', 'tier6.summer', 8.86),
                    ('lamp-home', 'tier6.other', 7.03),
                    ('lamp-flat', 'tier5.summer', 7.43),
                    ('lamp-flat', 'tier5.other', 5.83),
                    ('lamp-two', 'extra.summer', 1.04),
                    ('lamp-two', 'extra.other', 1.04),
                    ('lamp-three', 'extra.summer', 1.04),
                    ('lamp-three', 'extra.other', 1.04),
                    ('lamp-std-two', 'basic.summer', 236.2),
                    ('lamp-std-two', 'basic.other', 173.2),
                    ('lamp-std-two', 'basicOff.summer', 47.2),
                    ('lamp-std-two', 'basicOff.other', 34.6),
                    ('lamp-std-two', 'household.summer', 262.5),
                    ('lamp-std-two', 'household.other', 262.5),
                    ('lamp-std-two', 'peak.summer', 5.54),
                    ('lamp-std-two', 'peak.other', 5.39),
                    ('lamp-std-two', 'sat.summer', 2.76),
                    ('lamp-std-two', 'sat.other', 2.65),
                    ('lamp-std-two', 'off.summer', 2.27),
                    ('lamp-std-two', 'off.other', 2.15),
                    ('lamp-std-three', 'basic.summer', 236.2),
                    ('lamp-std-three', 'basic.other', 173.2),
                    ('lamp-std-three', 'basicHalf.summer', 173.2),
                    ('lamp-std-three', 'basicHalf.other', 173.2),
                    ('lamp-std-three', 'basicOff.summer', 47.2),
                    ('lamp-std-three', 'basicOff.other', 34.6),
                    ('lamp-std-three', 'household.summer', 262.5),
                    ('lamp-std-three', 'household.other', 262.5),
                    ('lamp-std-three', 'peak.summer', 8.12),
                    ('lamp-std-three', 'half.summer', 5.02),
                    ('lamp-std-three', 'half.other', 4.86),
                    ('lamp-std-three', 'sat.summer', 2.5),
                    ('lamp-std-three', 'sat.other', 2.4),
                    ('lamp-std-three', 'off.summer', 2.23),
                    ('lamp-std-three', 'off.other', 2.12),
                    ('low-two', 'basicOff.summer', 47.2),
                    ('low-two', 'basicOff.other', 34.6),
                    ('low-two', 'household.summer', 262.5),
                    ('low-two', 'household.other', 262.5),
                    ('low-two', 'sat.summer', 2.76),
                    ('low-two', 'sat.other', 2.65),
                    ('low-three', 'basic.summer', 236.2),
                    ('low-three', 'basic.other', 173.2),
                    ('low-three', 'basicHalf.summer', 173.2),
                    ('low-three', 'basicHalf.other', 173.2),
                    ('low-three', 'basicOff.summer', 47.2),
                    ('low-three', 'basicOff.other', 34.6),
                    ('low-three', 'household.summer', 262.5),
                    ('low-three', 'household.other', 262.5),
                    ('low-three', 'peak.summer', 8.12),
                    ('low-three', 'half.summer', 5.02),
                    ('low-three', 'half.other', 4.86),
                    ('low-three', 'sat.summer', 2.5),
                    ('low-three', 'sat.other', 2.4),
                    ('low-three', 'off.summer', 2.23),
                    ('low-three', 'off.other', 2.12),
                    ('high-two', 'basicOff.summer', 44.7),
                    ('high-two', 'basicOff.other', 33.3),
                    ('high-two', 'sat.summer', 2.77),
                    ('high-two', 'sat.other', 2.54),
                    ('high-three', 'basicHalf.summer', 166.9),
                    ('high-three', 'basicHalf.other', 166.9),
                    ('high-three', 'basicOff.summer', 44.7),
                    ('high-three', 'basicOff.other', 33.3),
                    ('high-three', 'sat.summer', 2.6),
                    ('high-three', 'sat.other', 2.41),
                    ('ehv-two', 'basic.summer', 217.3),
                    ('ehv-two', 'basic.other', 160.6),
                    ('ehv-two', 'basicOff.summer', 43.4),
                    ('ehv-two', 'basicOff.other', 32.1),
                    ('ehv-two', 'peak.summer', 6.17),
                    ('ehv-two', 'peak.other', 5.79),
                    ('ehv-two', 'sat.summer', 2.73),
                    ('ehv-two', 'sat.other', 2.48),
                    ('ehv-two', 'off.summer', 2.55),
                    ('ehv-two', 'off.other', 2.28),
                    ('ehv-three', 'basic.summer', 217.3),
                    ('ehv-three', 'basic.other', 160.6),
                    ('ehv-three', 'basicHalf.summer', 160.6),
                    ('ehv-three', 'basicHalf.other', 160.6),
                    ('ehv-three', 'basicOff.summer', 43.4),
                    ('ehv-three', 'basicOff.other', 32.1),
                    ('ehv-three', 'peak.summer', 8.69),
                    ('ehv-three', 'half.summer', 5.38),
                    ('ehv-three', 'half.other', 5.03),
                    ('ehv-three', 'sat.summer', 2.5),
                    ('ehv-three', 'sat.other', 2.31),
                    ('ehv-three', 'off.summer', 2.4),
                    ('ehv-three', 'off.other', 2.18)
                ) AS seed (plan_id, item, amount)
                JOIN scada_tariff_rate_versions AS version ON version.plan_id = seed.plan_id
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DELETE FROM scada_tariff_shown_plans WHERE plan_id IN ('lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three');

                DELETE FROM scada_tariff_rates AS rate USING scada_tariff_rate_versions AS version
                WHERE rate.version_id = version.id AND version.plan_id IN ('lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three');

                DELETE FROM scada_tariff_rate_versions WHERE plan_id IN ('lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three');

                DELETE FROM scada_tariff_rate_plans WHERE plan_id IN ('lamp-home', 'lamp-std-two', 'lamp-std-three', 'low-three', 'ehv-two', 'ehv-three');

                DELETE FROM scada_tariff_rates AS rate USING scada_tariff_rate_versions AS version
                WHERE rate.version_id = version.id
                    AND (split_part(rate.item, '.', 1) IN ('basicHalf', 'basicOff', 'household', 'sat', 'extra')
                        OR (version.plan_id = 'lamp-flat' AND split_part(rate.item, '.', 1) = 'tier5'));

                UPDATE scada_tariff_rates AS rate SET amount = seed.demo
                FROM (VALUES
                    ('lamp-flat', 'tier1.summer', 3.16, 2.71),
                    ('lamp-flat', 'tier1.other', 2.71, 2.28),
                    ('lamp-flat', 'tier2.summer', 4.07, 3.76),
                    ('lamp-flat', 'tier2.other', 3.41, 3.1),
                    ('lamp-flat', 'tier3.summer', 5.43, 4.46),
                    ('lamp-flat', 'tier3.other', 4.52, 3.61),
                    ('lamp-flat', 'tier4.summer', 7.33, 7.08),
                    ('lamp-flat', 'tier4.other', 6.11, 5.56),
                    ('low-flat', 'energy.other', 3.85, 3.87),
                    ('low-two', 'peak.summer', 5.05, 5.54),
                    ('low-two', 'peak.other', 4.82, 5.39),
                    ('low-two', 'off.summer', 2.18, 2.27),
                    ('low-two', 'off.other', 2.07, 2.15)
                ) AS seed (plan_id, item, demo, official)
                JOIN scada_tariff_rate_versions AS version
                    ON version.plan_id = seed.plan_id AND version.effective_from = DATE '2000-01-01'
                WHERE rate.version_id = version.id AND rate.item = seed.item AND rate.amount = seed.official;
                """);
        }
    }
}
