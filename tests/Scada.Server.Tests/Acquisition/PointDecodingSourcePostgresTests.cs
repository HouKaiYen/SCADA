using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Tests.Database;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Acquisition;

/// <summary>
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（與案場資料表測試共用專用測試資料庫）。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class PointDecodingSourcePostgresTests
{
    [SkippableFact]
    public async Task SourcesAreStoredInTableAndUsedSourceCannotBeDeleted()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        Guid device = Guid.NewGuid();
        Guid high = Guid.NewGuid();
        Guid low = Guid.NewGuid();
        Guid decimals = Guid.NewGuid();
        Guid derived = Guid.NewGuid();
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        database.AddRange(new Point(high, device, "40001", true, false), new Point(low, device, "40002", true, false),
            new Point(decimals, device, "40003", true, false));
        await database.SaveChangesAsync();

        PointDecodingRule rule = new(PointDecodingMode.Registers, [high, low], Format: RegisterFormat.UInt32,
            DecimalPlacesSource: decimals);
        PointDecodingConfiguration configuration = new() { PointId = derived, Revision = 1, Definition = "{}" };
        configuration.WriteRule(rule);
        database.AddRange(new Point(derived, device, "Fixture power", true, true), configuration);
        await database.SaveChangesAsync();

        database.ChangeTracker.Clear();
        List<(string Role, int Ordinal, Guid Source)> rows = (await database.Set<PointDecodingConfiguration>()
                .AsNoTracking().SingleAsync(item => item.PointId == derived)).Sources
            .Select(source => (source.Role, source.Ordinal, source.SourcePointId)).Order().ToList();
        Assert.Equal([("decimals", 0, decimals), ("value", 0, high), ("value", 1, low)], rows);
        string definition = await database.Database
            .SqlQuery<string>($"SELECT definition::text AS \"Value\" FROM scada_point_decoding WHERE point_id = {derived}")
            .SingleAsync();
        Assert.DoesNotContain(high.ToString(), definition);

        PointDecodingRule read = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .SingleAsync(item => item.PointId == derived)).ReadRule();
        Assert.Equal([high, low], read.Sources);
        Assert.Equal(decimals, read.DecimalPlacesSource);
        Assert.Null(read.MultiplierSource);

        PostgresException error = await Assert.ThrowsAsync<PostgresException>(() =>
            database.Database.ExecuteSqlAsync($"DELETE FROM scada_points WHERE id = {low}"));
        Assert.Equal(PostgresErrorCodes.RestrictViolation, error.SqlState);
    }
}
