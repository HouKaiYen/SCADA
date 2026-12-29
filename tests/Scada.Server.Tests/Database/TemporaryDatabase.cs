using System.Collections.Concurrent;
using System.Data.Common;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Tests.Database;

/// <summary>
/// 為一個測試建立並遷移的獨立資料庫，結束時刪除；背景工作會處理資料庫的全部資料，不能與其他測試共用。
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行，CI 未設定時失敗。
/// </summary>
internal sealed partial class TemporaryDatabase : IAsyncDisposable
{
    private readonly string admin;
    private readonly string name;
    private readonly string connection;
    private readonly TableRecorder recorder = new();

    private TemporaryDatabase(string admin, string name, string? schema)
    {
        this.admin = admin;
        this.name = name;
        NpgsqlConnectionStringBuilder builder = new(admin) { Database = name };
        if (schema is not null)
        {
            builder.SearchPath = $"\"{schema}\"";
        }

        connection = builder.ConnectionString;
    }

    /// <summary>由 <see cref="AddTo"/> 註冊的資料庫連線讀寫過的資料表。</summary>
    public IReadOnlyCollection<string> TouchedTables => [.. recorder.Tables.Keys.Order()];

    /// <summary>由 <see cref="AddTo"/> 註冊的資料庫連線執行過的指令數。</summary>
    public int Commands => recorder.Commands;

    /// <summary>設為 true 時，由 <see cref="AddTo"/> 註冊的資料庫連線一律失敗。</summary>
    public bool Unavailable
    {
        get => recorder.Unavailable;
        set => recorder.Unavailable = value;
    }

    public static async Task<TemporaryDatabase> CreateAsync(string? targetMigration = null, string? schema = null)
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        TemporaryDatabase created = new(connection, $"scada_migration_{Guid.NewGuid():N}", schema);
        await created.ExecuteAdminAsync($"CREATE DATABASE {created.name}");
        await using ScadaDbContext database = created.Open();
        if (schema is not null)
        {
            string create = $"CREATE SCHEMA \"{schema}\"";
            await database.Database.ExecuteSqlRawAsync(create);
        }

        await database.Database.MigrateAsync(targetMigration);
        return created;
    }

    /// <summary>測試本身使用的連線，不列入 <see cref="TouchedTables"/>。</summary>
    public ScadaDbContext Open() => new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);

    public void AddTo(IServiceCollection services) =>
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(connection).AddInterceptors(recorder));

    public void ForgetTouchedTables()
    {
        recorder.Tables.Clear();
        recorder.Commands = 0;
    }

    public async ValueTask DisposeAsync()
    {
        await using (NpgsqlConnection pooled = new(connection))
        {
            NpgsqlConnection.ClearPool(pooled);
        }
        await ExecuteAdminAsync($"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
    }

    private async Task ExecuteAdminAsync(string sql)
    {
        await using NpgsqlConnection open = new(admin);
        await open.OpenAsync();
        await using NpgsqlCommand command = new(sql, open);
        await command.ExecuteNonQueryAsync();
    }

    private sealed partial class TableRecorder : DbCommandInterceptor
    {
        public ConcurrentDictionary<string, bool> Tables { get; } = [];

        public volatile bool Unavailable;

        public volatile int Commands;

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Record(command);
            return ValueTask.FromResult(result);
        }

        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Record(command);
            return ValueTask.FromResult(result);
        }

        private void Record(DbCommand command)
        {
            if (Unavailable)
            {
                throw new InvalidOperationException("模擬資料庫中斷。");
            }

            Interlocked.Increment(ref Commands);
            foreach (Match table in TableName().Matches(command.CommandText))
            {
                Tables[table.Groups[1].Value] = true;
            }
        }

        [GeneratedRegex(@"(?:FROM|JOIN|INTO|UPDATE)\s+""?(scada_\w+)")]
        private static partial Regex TableName();
    }
}
