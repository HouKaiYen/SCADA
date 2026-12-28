using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 規格 api-architecture「查詢成本不隨歷史與設備數放大」：很少發生的系統操作不掃過整份稽核歷史。
public sealed class AuditQueryCostPostgresTests
{
    private sealed class Queries : DbCommandInterceptor
    {
        public List<(string Sql, NpgsqlParameter[] Parameters)> Audit { get; } = [];

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (command.CommandText.StartsWith("SELECT", StringComparison.Ordinal)
                && command.CommandText.Contains("scada_audit_events", StringComparison.Ordinal))
            {
                Audit.Add((command.CommandText, [.. command.Parameters.Cast<NpgsqlParameter>().Select(item => item.Clone())]));
            }
            return ValueTask.FromResult(result);
        }
    }

    [SkippableFact]
    public async Task RareSystemOperationsAreFoundThroughAnIndex()
    {
        await using TestSchema schema = await TestSchema.CreateAsync();
        Queries queries = new();
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(schema.Connection).AddInterceptors(queries));
        await using ServiceProvider provider = services.BuildServiceProvider();
        await using AsyncServiceScope scope = provider.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await database.Database.ExecuteSqlRawAsync("""
            INSERT INTO scada_audit_events (id, occurred_at, actor, operation, status_code)
            SELECT gen_random_uuid(), now() - make_interval(secs => step), 'operator', 'control.execute', 200
            FROM generate_series(1, 50000) AS step;
            INSERT INTO scada_audit_events (id, occurred_at, actor, operation, status_code)
            VALUES (gen_random_uuid(), now() - interval '1 year', 'system', 'server.start', 200);
            ANALYZE scada_audit_events;
            """);

        List<AuditReader.Entry> recent = await new AuditReader(database, new AuditTargetNames([]), [])
            .ListAsync(10, new(null, null, null, null, AuditReader.Category.System), default);
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        await new ServerLifecycle(scopes, new AuditLog(scopes, NullLogger<AuditLog>.Instance),
            new ServerRestart(new FakeServiceHost(), null!), TimeProvider.System, NullLogger<ServerLifecycle>.Instance)
            .StartAsync(default);

        Assert.Equal("server.start", Assert.Single(recent).Operation);
        Assert.Equal(2, queries.Audit.Count);
        foreach ((string sql, NpgsqlParameter[] parameters) in queries.Audit)
        {
            Assert.Contains("ix_audit_events_operation_occurred_at", await ExplainAsync(schema, sql, parameters));
        }
    }

    private static async Task<string> ExplainAsync(TestSchema schema, string sql, NpgsqlParameter[] parameters)
    {
        await using NpgsqlConnection connection = new(schema.Connection);
        await connection.OpenAsync();
        await using NpgsqlCommand command = new("EXPLAIN " + sql, connection);
        command.Parameters.AddRange(parameters);
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync();
        List<string> lines = [];
        while (await reader.ReadAsync())
        {
            lines.Add(reader.GetString(0));
        }
        return string.Join('\n', lines);
    }
}
