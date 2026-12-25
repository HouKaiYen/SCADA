using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>
/// 控制紀錄欄位的升級遷移：既有排程略過原因由回饋欄移到原因欄。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行（會建立並移除專用的暫時資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class ControlHistoryMigrationPostgresTests
{
    private const string BeforeMigration = "20261224034843_AlarmRuleIcon";

    [SkippableFact]
    public async Task UpgradeMovesScheduleSkipReasonsFromFeedbackToReason()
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
            await database.Database.ExecuteSqlRawAsync("""
                INSERT INTO scada_equipment_control_audit
                    ("Id", "PointId", "Actor", "Source", "Value", "AcceptedAt", "Outcome", "Feedback")
                SELECT gen_random_uuid(), gen_random_uuid(), actor, 'Schedule', 1, now(), outcome, feedback
                FROM (VALUES ('a', 'skipped', 'holiday'), ('b', 'skipped', 'invalidTarget'), ('c', 'written', 'timedOut'))
                    AS legacy (actor, outcome, feedback)
                """);

            await database.Database.MigrateAsync();

            List<string> rows = await database.Database.SqlQueryRaw<string>("""
                SELECT "Actor" || ':' || COALESCE("Feedback", '') || ':' || COALESCE("Reason", '') AS "Value"
                FROM scada_equipment_control_audit ORDER BY "Actor"
                """).ToListAsync();
            Assert.Equal(["a::holiday", "b::invalidTarget", "c:timedOut:"], rows);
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
