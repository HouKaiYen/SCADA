using Scada.Server.Modules.DataImport.PointTable;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>
/// 排程執行紀錄的升級遷移：文字鍵拆成排程、點位與種類欄位。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class ScheduleRunMigrationPostgresTests
{
    private const string BeforeMigration = "20261224131450_AlarmHistorySnapshots";

    [SkippableFact]
    public async Task UpgradeSplitsRunKeysAndDropsRunsWithoutSchedule()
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
            // 排程 1 同一點位控制與警報開關；排程 2 只控制警報開關（舊鍵沒有後綴）；排程 3 為舊格式定義
            await ExecuteAsync(temporary.ConnectionString, """
                INSERT INTO scada_managed_schedules ("Id", "Revision", "Draft", "Published", "Enabled")
                SELECT ('00000000-0000-0000-0000-00000000000' || key)::uuid, 1, definition::jsonb, definition::jsonb, true
                FROM (VALUES
                    ('1', '{"targets":[{"pointId":"00000000-0000-0000-0000-0000000000c1","kind":"control"},
                        {"pointId":"00000000-0000-0000-0000-0000000000c1","kind":"arming"}]}'),
                    ('2', '{"targets":[{"pointId":"00000000-0000-0000-0000-0000000000c2","kind":"arming"}]}'),
                    ('3', '{"targets":[{"pointId":"00000000-0000-0000-0000-0000000000c3","action":"disarm"}]}')
                ) AS legacy (key, definition);

                INSERT INTO scada_equipment_schedule_runs ("ScheduleId", "ScheduledAt", "Outcome")
                SELECT key, at::timestamptz, outcome
                FROM (VALUES
                    ('managed:00000000000000000000000000000001:000000000000000000000000000000c1', '2026-12-01Z', 'a'),
                    ('managed:00000000000000000000000000000001:000000000000000000000000000000c1:arming', '2026-12-01Z', 'b'),
                    ('managed:00000000000000000000000000000002:000000000000000000000000000000c2', '2026-12-01Z', 'c'),
                    ('managed:00000000000000000000000000000003:000000000000000000000000000000c3', '2026-12-01Z', 'd'),
                    ('managed:00000000000000000000000000000009:000000000000000000000000000000c1', '2026-12-01Z', 'gone'),
                    ('bdd-once', '2026-12-01Z', 'configured')
                ) AS legacy (key, at, outcome);
                """);

            await database.Database.MigrateAsync();

            List<string> runs = await database.Database.SqlQueryRaw<string>("""
                SELECT concat_ws(':', "Outcome", right("ScheduleId"::text, 1), right("PointId"::text, 2), "Kind") AS "Value"
                FROM scada_equipment_schedule_runs ORDER BY "Outcome"
                """).ToListAsync();
            Assert.Equal((IEnumerable<string>)["a:1:c1:control", "b:1:c1:arming", "c:2:c2:arming", "d:3:c3:arming"], runs);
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
