using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Alarms;

/// <summary>
/// 警報歷史的升級遷移：事件回填規則名稱與類別，只為歷史保留的失效規則刪除。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class AlarmHistoryMigrationPostgresTests
{
    private const string BeforeMigration = "20261224124259_AlarmReactions";

    [SkippableFact]
    public async Task UpgradeKeepsAlarmHistoryAndRemovesOnlyDeadRules()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_migration_{Guid.NewGuid():N}";
        NpgsqlConnectionStringBuilder temporary = new(connection) { Database = name, Pooling = false };
        await ExecuteAsync(connection, $"CREATE DATABASE {name}");
        try
        {
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
                .UseNpgsql(temporary.ConnectionString).Options);
            await database.Database.GetService<IMigrator>().MigrateAsync(BeforeMigration);
            await ExecuteAsync(temporary.ConnectionString, """
                INSERT INTO scada_equipment_interlock_rules ("Id", "Revision", "RunVersion", "Enabled", "Name")
                VALUES ('00000000-0000-0000-0000-0000000000a1', 1, 1, false, '回風高溫排風');

                INSERT INTO scada_devices (id, category_code, name, protocol)
                VALUES ('00000000-0000-0000-0000-0000000000d1', 'hvac', 'PLC', 'simulator');
                INSERT INTO scada_points (id, device_id, name, enabled)
                VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', '故障', false);

                INSERT INTO scada_alarm_rules (id, name, category, priority, origin_point_id, icon, automation_rule_id)
                SELECT ('00000000-0000-0000-0000-00000000000' || key)::uuid, name, category, 3, origin::uuid, icon, automation::uuid
                FROM (VALUES
                    ('1', '失效', 'hvac', NULL, NULL, NULL),
                    ('2', '點位警報', 'fire', '00000000-0000-0000-0000-0000000000c1', NULL, NULL),
                    ('3', '群組', 'hvac', NULL, NULL, NULL),
                    ('4', '連動', 'hvac', NULL, NULL, '00000000-0000-0000-0000-0000000000a1'),
                    ('5', '已刪除的連動', 'hvac', NULL, NULL, '00000000-0000-0000-0000-0000000000a2'),
                    ('6', '沒有事件', 'hvac', NULL, NULL, NULL),
                    ('7', '圖示群組', 'hvac', NULL, 'fan', NULL)
                ) AS legacy (key, name, category, origin, icon, automation);

                UPDATE scada_alarm_rules SET page_path = '/events/gate' WHERE name = '失效';

                INSERT INTO scada_alarm_sources (rule_id, point_id, active_value, condition, has_arming)
                SELECT ('00000000-0000-0000-0000-00000000000' || key)::uuid, '00000000-0000-0000-0000-0000000000c1',
                    1, 'equals', false
                FROM (VALUES ('2'), ('3')) AS live (key);

                INSERT INTO scada_alarm_events
                    (id, rule_id, raised_at, recovered_at, incomplete, triggered_point_ids, priority, alarm_text)
                SELECT gen_random_uuid(), ('00000000-0000-0000-0000-00000000000' || key)::uuid, now() - interval '1 day',
                    CASE WHEN active THEN NULL ELSE now() END, false, '{}', NULL, label
                FROM (VALUES ('1', false, 'a'), ('1', true, 'b'), ('2', true, 'c'), ('3', false, 'd'), ('4', true, 'e'),
                    ('5', true, 'f'), ('7', false, 'g')) AS legacy (key, active, label);
                """);

            await database.Database.MigrateAsync();

            List<string> rules = await database.Database.SqlQueryRaw<string>(
                """SELECT name AS "Value" FROM scada_alarm_rules ORDER BY name COLLATE "C" """).ToListAsync();
            Assert.Equal((IEnumerable<string>)["圖示群組", "沒有事件", "群組", "連動", "點位警報"], rules);
            // 事件：警報文字:名稱:類別:優先級:是否保留規則:是否復歸[:連結畫面]
            List<string> events = await database.Database.SqlQueryRaw<string>("""
                SELECT concat_ws(':', alarm_text, rule_name, rule_category, priority,
                    (rule_id IS NOT NULL)::int, (recovered_at IS NOT NULL)::int, rule_page_path) AS "Value"
                FROM scada_alarm_events ORDER BY alarm_text
                """).ToListAsync();
            Assert.Equal(
            [
                "a:失效:hvac:3:0:1:/events/gate", "b:失效:hvac:3:0:1:/events/gate", "c:點位警報:fire:3:1:0", "d:群組:hvac:3:1:1", "e:連動:hvac:3:1:0",
                "f:已刪除的連動:hvac:3:0:1", "g:圖示群組:hvac:3:1:1"
            ], events);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(connection, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    private static async Task ExecuteAsync(string connection, string sql)
    {
        await using NpgsqlConnection open = new(connection);
        await open.OpenAsync();
        await using NpgsqlCommand command = new(sql, open);
        await command.ExecuteNonQueryAsync();
    }
}
