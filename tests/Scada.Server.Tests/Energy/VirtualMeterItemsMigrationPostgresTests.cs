using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Energy;

/// <summary>
/// 虛擬電表新增虛功率與功率因數後，原本的顯示選擇如何延續。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行；本機未設定時略過，CI 未設定時失敗。
/// </summary>
public sealed class VirtualMeterItemsMigrationPostgresTests
{
    private const string BeforeMigration = "20261229062109_CommunicationModuleTemplates";

    [SkippableFact]
    public async Task MetersShowingEverythingShowTheNewItemsAndOthersKeepTheirChoice()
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
            await database.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_virtual_meters (id, name, show_power, show_energy, revision) VALUES
                    ({Guid.NewGuid()}, '1 全部', true, true, 1), ({Guid.NewGuid()}, '2 功率', true, false, 1),
                    ({Guid.NewGuid()}, '3 電量', false, true, 1);
                """);

            await database.Database.MigrateAsync();

            Assert.Equal(["1 全部|true|true|true|true", "2 功率|true|false|false|false", "3 電量|false|false|false|true"],
                await database.Database.SqlQueryRaw<string>("""
                    SELECT concat_ws('|', name, show_power::text, show_reactive_power::text, show_power_factor::text,
                        show_energy::text) AS "Value"
                    FROM scada_virtual_meters ORDER BY name
                    """).ToListAsync());
        }
        finally
        {
            await ExecuteAsync(connection!, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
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
