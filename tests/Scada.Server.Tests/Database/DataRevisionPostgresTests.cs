using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Database;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行；其他測試同時寫入同一個資料庫，只看本交易或本次提交的影響。</summary>
public sealed class DataRevisionPostgresTests
{
    [SkippableFact]
    public async Task CommittedSettingsChangeTheRevisionEvenWhenTheyCommitOutOfOrder()
    {
        await using ScadaDbContext reader = await OpenAsync();
        await using ScadaDbContext first = await OpenAsync();
        await using ScadaDbContext second = await OpenAsync();
        Guid early = Guid.NewGuid();
        Guid late = Guid.NewGuid();
        try
        {
            await using IDbContextTransaction opened = await first.Database.BeginTransactionAsync();
            await AddDeviceAsync(first, early);
            ulong pending = await CurrentTransactionAsync(first);
            Assert.False(await MarkedAsync(reader, pending));

            // 較晚開始的交易先提交，較早開始的後提交，兩次都要看得到改變
            DataRevision before = await DataRevision.ReadAsync(reader, default);
            await AddDeviceAsync(second, late);
            DataRevision afterLate = await DataRevision.ReadAsync(reader, default);
            Assert.NotEqual(before.Settings, afterLate.Settings);

            await opened.CommitAsync();
            Assert.True(await MarkedAsync(reader, pending));
            Assert.NotEqual(afterLate.Settings, (await DataRevision.ReadAsync(reader, default)).Settings);
        }
        finally
        {
            await reader.Set<Device>().Where(device => device.Id == early || device.Id == late).ExecuteDeleteAsync();
        }
    }

    [SkippableTheory]
    [InlineData("UPDATE scada_points SET enabled = enabled WHERE false", "settings")]
    [InlineData("DELETE FROM scada_alarm_sources WHERE false", "settings")]
    [InlineData("UPDATE scada_virtual_button_states SET is_on = is_on WHERE false", "settings")]
    [InlineData("""UPDATE scada_equipment_interlock_rules SET "Enabled" = "Enabled" WHERE false""", "settings")]
    [InlineData("UPDATE scada_alarm_events SET recovered_at = recovered_at WHERE false", "alarms")]
    [InlineData("""UPDATE scada_equipment_interlock_rules SET "RuntimeStateJson" = NULL, "LastTriggeredAt" = NULL WHERE false""", null)]
    [InlineData("DELETE FROM scada_point_samples WHERE false", null)]
    [InlineData("DELETE FROM scada_audit_events WHERE false", null)]
    public async Task OnlyWritesThatAffectBackgroundDecisionsAreMarked(string sql, string? kind)
    {
        await using ScadaDbContext database = await OpenAsync();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();

        await database.Database.ExecuteSqlRawAsync(sql);

        string[] marked = await database.Database.SqlQueryRaw<string>(
            """SELECT kind AS "Value" FROM scada_settings_changes WHERE transaction_id = pg_current_xact_id()""").ToArrayAsync();
        Assert.Equal(kind is null ? [] : [kind], marked);
    }

    [SkippableFact]
    public async Task OldMarksAreRemoved()
    {
        await using ScadaDbContext database = await OpenAsync();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();
        await database.Database.ExecuteSqlRawAsync("""
            INSERT INTO scada_settings_changes (kind, transaction_id, changed_at)
            VALUES ('settings', '1', now() - interval '1 hour'), ('settings', '2', now())
            """);

        await DataRevision.TrimAsync(database, default);

        Assert.Equal(["2"], await database.Database.SqlQueryRaw<string>("""
            SELECT transaction_id::text AS "Value" FROM scada_settings_changes WHERE transaction_id IN ('1', '2')
            """).ToArrayAsync());
    }

    private static Task<ulong> CurrentTransactionAsync(ScadaDbContext database) =>
        database.Database.SqlQueryRaw<ulong>("""SELECT pg_current_xact_id()::text::numeric AS "Value" """).SingleAsync();

    private static Task<bool> MarkedAsync(ScadaDbContext database, ulong transaction) =>
        database.Set<DataChange>().AnyAsync(change => change.TransactionId == transaction && change.Kind == "settings");

    private static async Task AddDeviceAsync(ScadaDbContext database, Guid id)
    {
        database.Add(new Device(id, "ventilation", "Fixture revision", "simulation"));
        await database.SaveChangesAsync();
    }

    private static async Task<ScadaDbContext> OpenAsync()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);
        return database;
    }
}
