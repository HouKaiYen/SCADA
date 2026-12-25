using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Energy;

/// <summary>
/// 舊版整包 JSON 的需量卸載設定遷移到正規化資料表。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行；本機未設定時略過，CI 未設定時失敗。
/// </summary>
public sealed class DemandSheddingMigrationPostgresTests
{
    private const string BeforeMigration = "20261225013148_AddPublicViewExternalEntry";

    [SkippableFact]
    public async Task OldSettingsBecomeDisabledSharedSettingsAwaitingReview()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_migration_{Guid.NewGuid():N}";
        await ExecuteAsync(connection!, $"CREATE DATABASE {name}");
        try
        {
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>()
                .UseNpgsql(new NpgsqlConnectionStringBuilder(connection) { Database = name, Pooling = false }.ConnectionString)
                .Options);
            await database.Database.GetService<IMigrator>().MigrateAsync(BeforeMigration);

            Guid first = Guid.NewGuid(), second = Guid.NewGuid(), deleted = Guid.NewGuid();
            string json = $$"""
                {"Enabled":true,"StageCount":2,"Stages":[
                  {"ShedAbove":450,"RestoreAtOrBelow":400,"DelaySeconds":60,"Devices":["{{first}}","{{deleted}}"]},
                  {"ShedAbove":480,"RestoreAtOrBelow":430,"DelaySeconds":90,"Devices":["{{second}}","{{first}}"]}]}
                """;
            await database.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES
                    ({first}, 'CH-1', 'hvac', 0), ({second}, 'CH-2', 'hvac', 0);
                INSERT INTO scada_demand_configuration (singleton, configuration) VALUES (true, CAST({json} AS jsonb));
                """);

            await database.Database.MigrateAsync();

            Assert.Equal(["1|false|2|60|450|400|60|true||"], await ColumnAsync(database, """
                SELECT concat_ws('|', revision, enabled::text, stage_count, delay_sec, threshold_kw, restore_below_kw,
                    restore_delay_sec, needs_review::text, coalesce(contract_kw::text, ''),
                    coalesce(source_equipment_id::text, source_virtual_meter_id::text, '')) AS "Value"
                FROM scada_demand_shedding_settings
                """));
            Assert.Equal(["1|提示|需量卸載：第 1 階段已卸載", "2|一般|需量卸載：第 2 階段已卸載"], await ColumnAsync(database, """
                SELECT concat_ws('|', stage, alarm_level, alarm_text) AS "Value" FROM scada_demand_shedding_stages ORDER BY stage
                """));
            Assert.Equal([$"1|{first}", $"2|{second}"], await ColumnAsync(database, """
                SELECT concat_ws('|', stage, equipment_id) AS "Value" FROM scada_demand_shedding_devices ORDER BY stage, position
                """));
        }
        finally
        {
            await ExecuteAsync(connection!, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    private static Task<List<string>> ColumnAsync(ScadaDbContext database, string sql) =>
        database.Database.SqlQueryRaw<string>(sql).ToListAsync();

    private static async Task ExecuteAsync(string connection, string sql)
    {
        await using NpgsqlConnection open = new(connection);
        await open.OpenAsync();
        await using NpgsqlCommand command = new(sql, open);
        await command.ExecuteNonQueryAsync();
    }
}
