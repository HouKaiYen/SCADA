using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Energy.Usage;

namespace Scada.Server.Tests.Energy;

/// <summary>
/// 各表的取樣時間不一致時的加總。需要 PostgreSQL 且連線帳號可建立資料庫：
/// 設定 SCADA_SITE_TEST_CONNECTION 時執行；本機未設定時略過，CI 未設定時失敗。
/// </summary>
public sealed class MeterSampleReaderPostgresTests
{
    private static readonly DateTime Start = new(2026, 12, 30, 0, 0, 0, DateTimeKind.Utc);
    private static readonly TimeSpan Minute = TimeSpan.FromMinutes(1);

    [SkippableFact]
    public async Task MembersNotYetSampledKeepTheirLastValueAndOfflineMembersAreExcluded()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_samples_{Guid.NewGuid():N}";
        await ExecuteAsync(connection!, $"CREATE DATABASE {name}");
        try
        {
            string target = new NpgsqlConnectionStringBuilder(connection) { Database = name, Pooling = false }.ConnectionString;
            await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(target).Options);
            await database.Database.MigrateAsync();
            Guid[] power = [.. Enumerable.Range(0, 4).Select(_ => Guid.NewGuid())];
            Guid[] reactive = [.. Enumerable.Range(0, 2).Select(_ => Guid.NewGuid())];
            // 沒有自訂週期時採預設的 60 秒；第 1 分鐘只有第一顆表已經存檔
            await AddAsync(target,
                (power[0], 0, 30), (power[0], 60, 33), (power[0], 600, 40),
                (power[1], 2, 50),
                // 第 0 分鐘內斷線
                (power[2], 1, 5), (power[2], 30, null),
                // 早就沒有讀值，但沒有留下斷線紀錄
                (power[3], -600, 7),
                (reactive[0], 0, 20), (reactive[0], 60, 20), (reactive[1], 2, 40));
            MeterSampleReader reader = new(database);

            Dictionary<DateTime, double> sums = await reader.AveragesAsync(power, Start, Start.AddSeconds(605), Minute, Start, default);

            // 沒有任何表存檔的區間仍沒有資料；第 10 分鐘時第二顆表的讀值已經過舊
            Assert.Equal([(0, 85d), (1, 83d), (10, 40d)], Minutes(sums));

            (Dictionary<DateTime, double> totals, Dictionary<DateTime, double> factors) =
                await reader.ReactiveAsync(power[..2], reactive, Start, Start.AddSeconds(65), Minute, Start, default);
            Assert.Equal([(0, 60d), (1, 60d)], Minutes(totals));
            Assert.Equal([(0, 0.8), (1, 0.81)], [.. Minutes(factors).Select(item => (item.Minute, Math.Round(item.Value, 2)))]);
        }
        finally
        {
            await ExecuteAsync(connection!, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    private static (int Minute, double Value)[] Minutes(Dictionary<DateTime, double> values)
    {
        return [.. values.OrderBy(item => item.Key).Select(item => ((int)(item.Key - Start).TotalMinutes, item.Value))];
    }

    private static async Task AddAsync(string connection, params (Guid Point, int Second, double? Value)[] samples)
    {
        await using NpgsqlConnection open = new(connection);
        await open.OpenAsync();
        // 只測彙總，不建立點位
        await using (NpgsqlCommand skipKeys = new("SET session_replication_role = replica", open))
        {
            await skipKeys.ExecuteNonQueryAsync();
        }

        foreach ((Guid point, int second, double? value) in samples)
        {
            await using NpgsqlCommand command = new(
                "INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ($1, $2, $3, $4)", open);
            command.Parameters.AddWithValue(point);
            command.Parameters.AddWithValue(Start.AddSeconds(second));
            command.Parameters.AddWithValue((object?)value ?? DBNull.Value);
            command.Parameters.AddWithValue(value is null ? "communicationLost" : "good");
            await command.ExecuteNonQueryAsync();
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
