using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.OperationLog;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Tests.Database;

/// <summary>
/// 查詢成本不可隨設備數平方或歷史筆數成長。
/// 需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行；本機未設定時略過，CI 未設定時失敗。
/// </summary>
public sealed class QueryScalePostgresTests
{
    private const int Devices = 60;

    /// <summary>記下送到資料庫的查詢。</summary>
    private sealed class Recorder : DbCommandInterceptor
    {
        public List<string> Commands { get; } = [];

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Commands.Add(command.CommandText);
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }

    [SkippableFact]
    public async Task OverviewReadsTheLatestSampleOfEachPointOnce()
    {
        await RunAsync(async (database, recorder, _) =>
        {
            await new OverviewService(database, null!, null!).SummarizeAsync(default);

            string query = Assert.Single(recorder.Commands, command => command.Contains("scada_point_samples", StringComparison.Ordinal));
            int points = await database.Set<Point>().CountAsync();
            Assert.InRange(await SampleLookupsAsync(database, query), Devices, points);
        });
    }

    [SkippableFact]
    public async Task ReadingMoreEquipmentDoesNotAddQueries()
    {
        await RunAsync(async (database, recorder, equipment) =>
        {
            EquipmentContentReader reader = new(database);
            EquipmentContent one = await reader.ReadAsync(equipment[0], default);
            int queries = recorder.Commands.Count;
            recorder.Commands.Clear();

            IReadOnlyDictionary<Guid, EquipmentContent> all = await reader.ReadAsync(equipment, default);

            Assert.Equal(queries, recorder.Commands.Count);
            Assert.Equal(Devices, all.Count);
            // 每台只拿到自己的點位
            Assert.Equal(one.Points.Single().Id, all[equipment[0]].Points.Single().Id);
            Assert.Equal(Devices, all.Values.Select(content => content.Points.Single().Id).Distinct().Count());
        });
    }

    [SkippableFact]
    public async Task OperationLogDoesNotWalkHistoryThatCannotMatch()
    {
        await RunAsync(async (database, recorder, equipment) =>
        {
            Guid other = await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipment[0])
                .Select(point => point.PointId).SingleAsync();
            Guid wanted = await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipment[1])
                .Select(point => point.PointId).SingleAsync();
            DateTimeOffset start = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
            // 要找的只有最舊的一筆，前面有好幾批不相關的紀錄；同一時間的紀錄超過一批時也不可卡住
            EquipmentControlAudit[] created =
            [
                Command(wanted, "wanted-operator", start),
                .. Enumerable.Range(1, 1200).Select(_ => Command(other, "someone", start.AddDays(1))),
            ];
            database.AddRange(created);
            await database.SaveChangesAsync();
            OperationLogQuery log = new(database, new InterlockTargets(database, new ConfigurationBuilder().Build()),
                new ConfigurationBuilder().Build());

            foreach (OperationFilter filter in new OperationFilter[]
            {
                new(start, null, null, null, "WANTED-oper", null, null),
                new(start, null, null, null, "規模測試設備 1－", null, null),
                new(start, null, null, null, null, null, equipment[1]),
            })
            {
                recorder.Commands.Clear();
                OperationPage page = await log.ListAsync(filter, null, 50, null, null, default);
                Assert.Equal("wanted-operator", Assert.Single(page.Items).Actor);
                Assert.Single(recorder.Commands, command => command.Contains("FROM scada_equipment_control_audit", StringComparison.Ordinal));
            }

            // 資料庫可能留有其他測試的紀錄：限定期間讀取，並只比對這裡建立的
            OperationFilter period = new(start, start.AddDays(2), null, null, null, null, null);
            OperationPage first = await log.ListAsync(period, null, 700, null, null, default);
            OperationPage rest = await log.ListAsync(period, OperationCursor.Parse(first.Next!), 700, null, null, default);
            Assert.Null(rest.Next);
            Guid[] listed = [.. first.Items.Concat(rest.Items).Select(item => item.Id)];
            Assert.Equal(listed.Length, listed.Distinct().Count());
            Assert.Empty(created.Select(item => item.Id).Except(listed));
            // 只查連動開關時不必讀控制紀錄
            recorder.Commands.Clear();
            await log.ListAsync(new(start, null, null, null, null, null, null, ["control.interlock-enable"]), null, 50, null, null, default);
            Assert.DoesNotContain(recorder.Commands, command => command.Contains("FROM scada_equipment_control_audit", StringComparison.Ordinal));
        });
    }

    [SkippableFact]
    public async Task LiveAlarmsDoNotReadFinishedHistory()
    {
        await RunAsync(async (database, _, _) =>
        {
            Guid point = Guid.NewGuid();
            await database.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_alarm_events (id, rule_name, rule_category, raised_at, recovered_at, acknowledged_at,
                    acknowledged_by, priority, level, subsystem_id, triggered_point_ids, incomplete)
                SELECT gen_random_uuid(), '規模測試', 'energy', now() - number * interval '1 minute',
                    CASE WHEN number > 3 THEN now() END, CASE WHEN number > 3 THEN now() END, 'someone', 3, '一般', 'energy',
                    ARRAY[{point}::uuid], false
                FROM generate_series(1, 20000) AS number
                """);
            await database.Database.ExecuteSqlRawAsync("ANALYZE scada_alarm_events");
            AlarmService alarms = new(database, new ConfigurationBuilder().Build(), TimeProvider.System, null!, null!);
            long before = await WholeTableReadsAsync();

            AlarmService.AlarmCounts counts = Assert.IsType<AlarmService.AlarmCounts>(
                (await alarms.CountAsync(new(Subsystem: "energy", Level: "一般"), null, false, default)).Data);
            await alarms.LiveAsync(new(), null, null, false, null, null, false, default);
            await alarms.LiveAsync(new(PointIds: [point], Recovered: false), null, null, false, null, null, false, default);
            await alarms.LiveAsync(new(Level: "一般", Acknowledged: false), null, null, true, null, null, false, default);

            Assert.InRange(counts.Levels.Sum(level => level.Active), 3, 1000);
            Assert.Equal(before, await WholeTableReadsAsync());

            Task<long> WholeTableReadsAsync() => database.Database.SqlQuery<long>($"""
                SELECT seq_scan AS "Value" FROM pg_stat_xact_user_tables WHERE relname = 'scada_alarm_events'
                """).SingleAsync();
        });
    }

    [SkippableFact]
    public async Task ControlSummariesUseTheSameNumberOfQueriesForAnyNumberOfPoints()
    {
        await RunAsync(async (database, recorder, equipment) =>
        {
            DateTimeOffset start = DateTimeOffset.UtcNow.AddMinutes(-10);
            Guid[] points = await database.Set<EquipmentPoint>().Where(item => equipment.Contains(item.EquipmentId))
                .OrderBy(item => item.PointId).Select(item => item.PointId).ToArrayAsync();
            EquipmentControlAudit released = new(Guid.NewGuid(), points[1], "newest", "Manual", 0, start.AddMinutes(2))
            {
                Outcome = "written",
                TargetKind = EquipmentControlService.ReleaseKind,
            };
            database.AddRange(Command(points[0], "older", start), Command(points[0], "newest", start.AddMinutes(1)),
                Command(points[1], "older", start), released);
            await database.SaveChangesAsync();
            IConfiguration configuration = new ConfigurationBuilder().Build();
            ControlHistoryReader reader = new(database, new UpcomingSchedules(database, configuration, TimeProvider.System));

            recorder.Commands.Clear();
            await reader.SummariesAsync([points[0]], "control", null, default);
            int single = recorder.Commands.Count;
            recorder.Commands.Clear();
            IReadOnlyList<ControlSummary> all = await reader.SummariesAsync(points, "control", null, default);

            Assert.Equal(single, recorder.Commands.Count);
            Assert.Equal(points, all.Select(item => item.PointId));
            Assert.Equal("newest", all[0].Last?.Actor);
            Assert.True(all[1].Last?.Released);
            Assert.Null(all[2].Last);
            Assert.All(all, item => Assert.NotNull(item.Current));
        });
    }

    private static EquipmentControlAudit Command(Guid point, string actor, DateTimeOffset at) =>
        new(Guid.NewGuid(), point, actor, "Manual", 1, at) { Outcome = "written", TargetKind = "control" };

    /// <summary>執行計畫中讀取樣本表的總次數。</summary>
    private static async Task<double> SampleLookupsAsync(ScadaDbContext database, string query)
    {
        await using DbCommand command = database.Database.GetDbConnection().CreateCommand();
        command.Transaction = database.Database.CurrentTransaction!.GetDbTransaction();
        command.CommandText = "EXPLAIN (ANALYZE, FORMAT JSON) " + query;
        using JsonDocument plan = JsonDocument.Parse((string)(await command.ExecuteScalarAsync())!);
        return Lookups(plan.RootElement[0].GetProperty("Plan"));

        static double Lookups(JsonElement node) =>
            (node.TryGetProperty("Relation Name", out JsonElement table) && table.GetString() == "scada_point_samples"
                ? node.GetProperty("Actual Loops").GetDouble() : 0)
            + (node.TryGetProperty("Plans", out JsonElement children) ? children.EnumerateArray().Sum(Lookups) : 0);
    }

    /// <summary>建立多台各有一個點位與讀值的設備；變更全部復原，不留在共用的測試資料庫。</summary>
    private static async Task RunAsync(Func<ScadaDbContext, Recorder, Guid[], Task> verify)
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        Recorder recorder = new();
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection)
            .AddInterceptors(recorder).Options);
        await database.Database.MigrateAsync();
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync();

        Guid device = Guid.NewGuid();
        database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
        await database.SaveChangesAsync();
        Guid[] equipment = [.. Enumerable.Range(0, Devices).Select(_ => Guid.NewGuid())];
        Guid[] points = [.. equipment.Select(_ => Guid.NewGuid())];
        Guid address = Guid.NewGuid();
        database.Add(new Point(address, device, "40001", true, false));
        database.AddRange(points.Select(id => new Point(id, device, "運轉", true, true)));
        database.AddRange(equipment.Select((id, index) =>
            new EquipmentItem { Id = id, Name = $"規模測試設備 {index}", SubsystemId = "energy" }));
        await database.SaveChangesAsync();
        database.AddRange(points.Select((id, index) => new EquipmentPoint { PointId = id, EquipmentId = equipment[index] }));
        database.AddRange(points.Select(id => new PointDecodingConfiguration
        {
            PointId = id,
            Definition = """{"mode":"direct"}""",
            Sources = [new PointDecodingSource(PointDecodingSource.Value, 0, address)]
        }));
        await database.SaveChangesAsync();
        foreach (Guid point in points)
        {
            await database.Database.ExecuteSqlAsync($"""
                INSERT INTO scada_point_samples (point_id, sampled_at, value, quality) VALUES ({point}, now(), 1, 'good')
                """);
        }
        database.ChangeTracker.Clear();
        recorder.Commands.Clear();
        await verify(database, recorder, equipment);
    }
}
