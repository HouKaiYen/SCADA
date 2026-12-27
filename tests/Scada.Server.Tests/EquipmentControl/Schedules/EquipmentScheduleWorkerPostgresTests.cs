using Scada.Server.Modules.DataImport.PointTable;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>
/// 排程執行紀錄與排程刪除。需要 PostgreSQL 且連線帳號可建立資料庫：設定 SCADA_SITE_TEST_CONNECTION 時執行
/// （會建立並移除專用的暫時資料庫）。本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class EquipmentScheduleWorkerPostgresTests
{
    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Control : IEquipmentControl
    {
        public ConcurrentQueue<EquipmentControlRequest> Requests { get; } = new();
        public Func<EquipmentControlRequest, Task> OnExecute { get; set; } = _ => Task.CompletedTask;

        public async Task<EquipmentControlAudit> ExecuteAsync(EquipmentControlRequest request,
            CancellationToken cancellationToken)
        {
            Requests.Enqueue(request);
            await OnExecute(request);
            return new(Guid.NewGuid(), request.PointId, request.Actor, "Schedule", request.Value, DateTimeOffset.UtcNow);
        }

        public Task QueueAsync(EquipmentControlRequest request, CancellationToken cancellationToken) =>
            ExecuteAsync(request, cancellationToken);
    }

    [SkippableFact]
    public async Task DeletedSchedulesSendNothingAndRestartDoesNotReplay()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");

        string name = $"scada_schedule_{Guid.NewGuid():N}";
        string temporary = new NpgsqlConnectionStringBuilder(connection) { Database = name, Pooling = false }.ConnectionString;
        await ExecuteAsync(connection, $"CREATE DATABASE {name}");
        try
        {
            await RunAsync(temporary);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ExecuteAsync(connection, $"DROP DATABASE IF EXISTS {name} WITH (FORCE)");
        }
    }

    private static async Task RunAsync(string connection)
    {
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(90));
        CancellationToken token = timeout.Token;
        // 案場時區固定 UTC+8；排定時間為起算後兩分鐘的整分
        DateTimeOffset start = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));
        DateTimeOffset due = start.AddMinutes(2);
        Guid[] points = [Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()];
        Guid[] schedules = [Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()];
        (Guid deletedWhileSending, Guid deletedBeforeClaim, Guid kept) = (schedules[0], schedules[1], schedules[2]);
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(
            points.ToDictionary(id => $"EquipmentControl:Points:{id}:Writable", _ => (string?)"true")).Build();
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(connection));
        await using ServiceProvider provider = services.BuildServiceProvider();
        await using AsyncServiceScope scope = provider.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await database.Database.MigrateAsync(token);
        Device device = new(Guid.NewGuid(), "ventilation", "Fixture", "simulation");
        database.Add(device);
        database.AddRange(points.Select((id, index) => new Point(id, device.Id, $"P{index}", true, false)));
        foreach ((Guid id, Guid point) in schedules.Zip(points))
        {
            string definition = JsonSerializer.Serialize(new ScheduleService.Definition(
                [new(point, Kind: "control")], Name: "公共區照明", Mode: "once", Date: DateOnly.FromDateTime(due.DateTime),
                Entries: [new(due.ToString("HH:mm", CultureInfo.InvariantCulture), [new(0, "set", 1)])]),
                ScheduleDefinitions.Json);
            database.Add(new ManagedSchedule
            {
                Id = id,
                Revision = 1,
                Draft = definition,
                Published = definition,
                Enabled = true,
                EffectiveAt = start.ToUniversalTime()
            });
        }
        await database.SaveChangesAsync(token);

        Control control = new()
        {
            OnExecute = request => request.ScheduleId == deletedWhileSending
                ? ExecuteAsync(connection, $"DELETE FROM scada_managed_schedules WHERE \"Id\" = '{deletedWhileSending}'")
                : Task.CompletedTask
        };
        Clock clock = new(start);
        async Task<EquipmentScheduleWorker> StartAsync()
        {
            clock.Now = start;
            EquipmentScheduleWorker worker = new(provider.GetRequiredService<IServiceScopeFactory>(), configuration,
                control, null!, clock, new TestRunPermit(), NullLogger<EquipmentScheduleWorker>.Instance);
            await worker.StartAsync(token);
            await Task.Delay(500, token);
            return worker;
        }

        // 執行紀錄：排程、點位、種類與是否記下控制紀錄
        async Task<List<string>> RunsAsync() => await database.Database.SqlQueryRaw<string>("""
            SELECT concat_ws(':', "ScheduleId", "PointId", "Kind", "Outcome", ("CommandId" IS NOT NULL)::int) AS "Value"
            FROM scada_equipment_schedule_runs
            """).ToListAsync(token);

        using (EquipmentScheduleWorker worker = await StartAsync())
        {
            // 刪除尚未提交時背景工作等待；提交後讀到的已不含該排程
            await using NpgsqlConnection deleting = new(connection);
            await deleting.OpenAsync(token);
            await using (NpgsqlTransaction transaction = await deleting.BeginTransactionAsync(token))
            {
                await using NpgsqlCommand delete = new(
                    $"DELETE FROM scada_managed_schedules WHERE \"Id\" = '{deletedBeforeClaim}'", deleting, transaction);
                await delete.ExecuteNonQueryAsync(token);
                clock.Now = due.AddSeconds(30);
                await Task.Delay(1500, token);
                Assert.Empty(control.Requests);
                await transaction.CommitAsync(token);
            }

            // 等兩筆都送出並記下結果；之後再留一段時間，確認沒有多送
            while (control.Requests.Count < 2 || (await RunsAsync()).Count == 0)
            {
                await Task.Delay(50, token);
            }
            await Task.Delay(1000, token);
            await worker.StopAsync(token);
        }

        Assert.Equal(new[] { deletedWhileSending, kept }.Order(), control.Requests.Select(item => item.ScheduleId!.Value).Order());
        string[] expected = [$"{kept}:{points[2]}:control:submitted:1"];
        Assert.Equal(expected, await RunsAsync());

        // 重新啟動：起算時間仍早於排定時間，靠執行紀錄避免重送
        using (EquipmentScheduleWorker restarted = await StartAsync())
        {
            clock.Now = due.AddSeconds(30);
            await Task.Delay(2000, token);
            await restarted.StopAsync(token);
        }

        Assert.Equal(2, control.Requests.Count);
        Assert.Equal(expected, await RunsAsync());
    }

    private static async Task ExecuteAsync(string connection, string sql)
    {
        await using NpgsqlConnection open = new(connection);
        await open.OpenAsync();
        await using NpgsqlCommand command = new(sql, open);
        await command.ExecuteNonQueryAsync();
    }
}
