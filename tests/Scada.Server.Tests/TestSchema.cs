using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests;

/// <summary>在 SCADA_SITE_TEST_CONNECTION 的資料庫內建立獨立的 schema 並套用遷移，用完整個移除。</summary>
internal sealed class TestSchema : IAsyncDisposable
{
    private readonly string _admin;
    private readonly string _name = $"test_{Guid.NewGuid():N}";

    private TestSchema(string admin) => _admin = admin;

    public string Connection =>
        new NpgsqlConnectionStringBuilder(_admin) { SearchPath = _name, Pooling = false }.ConnectionString;

    public static async Task<TestSchema> CreateAsync()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        TestSchema schema = new(connection);
        await schema.ExecuteAsync($"CREATE SCHEMA {schema._name}");
        await using ScadaDbContext database = schema.Open();
        await database.Database.MigrateAsync();
        return schema;
    }

    public ScadaDbContext Open() => new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(Connection).Options);

    public async ValueTask DisposeAsync() => await ExecuteAsync($"DROP SCHEMA IF EXISTS {_name} CASCADE");

    private async Task ExecuteAsync(string sql)
    {
        await using NpgsqlConnection connection = new(_admin);
        await connection.OpenAsync();
        await using NpgsqlCommand command = new(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
