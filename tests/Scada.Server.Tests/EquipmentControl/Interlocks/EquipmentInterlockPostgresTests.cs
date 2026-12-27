using Scada.Server.Modules.Sampling.Acquisition;
using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Scada.Server.Tests.Database;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Scada.Server.Database;
using Scada.Server.Modules;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Accounts;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>
/// 需要 PostgreSQL：設定 SCADA_INTERLOCK_TEST_CONNECTION 時執行，會遷移資料庫並寫入測試資料，請指向專用的測試資料庫。
/// 本機未設定時略過；CI（環境變數 CI=true）未設定時失敗。
/// </summary>
public sealed class EquipmentInterlockPostgresTests
{
    [SkippableFact]
    public async Task InterlockRulesWriteAcrossSystemsConfirmFeedbackAndStopWhenDisabled()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_INTERLOCK_TEST_CONNECTION");
        // CI 一律要執行：環境變數漏設時失敗，避免情境被略過而 CI 仍顯示通過
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_INTERLOCK_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_INTERLOCK_TEST_CONNECTION，略過 PostgreSQL 情境。");

        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(60));
        CancellationToken token = timeout.Token;
        Guid source = Guid.NewGuid();
        Guid first = Guid.NewGuid();
        Guid second = Guid.NewGuid();
        Guid ruleId = Guid.NewGuid();
        Guid ventilation = Guid.NewGuid();
        Guid lighting = Guid.NewGuid();
        IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [$"EquipmentControl:Points:{first}:Writable"] = "true",
            [$"EquipmentControl:Points:{first}:ManualActions:set-level"] = "5",
            [$"EquipmentControl:Points:{second}:Writable"] = "true"
        }).Build();
        ServiceCollection services = new();
        services.AddLogging();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(connection));
        services.AddScoped<RoleAccess>();
        services.AddScoped<IEquipmentScope, EquipmentAccessScope>();
        services.AddScoped<ISiteViewingScope, SiteAccessScope>();
        services.AddScoped<IAutomationAlarms, FailingAlarms>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        await using AsyncServiceScope scope = provider.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        await SharedDatabase.MigrateAsync(database, token);
        string operatorName = $"fixture-{ruleId:N}";
        database.Accounts.Add(new Account { Username = operatorName, PasswordHash = "fixture", Role = "operator" });
        database.AddRange(new Device(ventilation, "ventilation", "Fixture ventilation", "simulation"),
            new Device(lighting, "lighting", "Fixture lighting", "simulation"));
        database.AddRange(new Point(source, lighting, "Source", true, false),
            new Point(first, ventilation, "First", true, false),
            new Point(second, lighting, "Second", true, false));
        database.AddRange(new PointBinding(source, "source"), new PointBinding(first, "first"),
            new PointBinding(second, "second"));
        await database.SaveChangesAsync(token);
        // 操作員內建角色可手動控制全部子系統的設備：點位所屬設備在送排風子系統，設定值動作（set-level）即授權
        Guid equipment = Guid.NewGuid();
        database.Add(new EquipmentItem { Id = equipment, Name = $"Fixture-{equipment:N}"[..20], SubsystemId = "ventilation" });
        await database.SaveChangesAsync(token);
        database.Add(new EquipmentPoint { PointId = first, EquipmentId = equipment, DisplayOrder = 0, Writable = true });
        await database.SaveChangesAsync(token);

        CurrentReadings readings = new();
        SamplingProgress progress = new();
        async Task SampleAsync(double value)
        {
            PointSample sample = new(source, DateTime.UtcNow, value, "good");
            database.Add(sample);
            await database.SaveChangesAsync(token);
            // 採集服務存檔後更新目前讀值並通知
            readings.Apply([sample]);
            progress.Completed(new SamplingRound(sample.SampledAt, new HashSet<Guid>()));
        }

        async Task<List<EquipmentControlAudit>> AuditAsync(int expected)
        {
            while (true)
            {
                List<EquipmentControlAudit> audit = await database.Set<EquipmentControlAudit>().AsNoTracking()
                    .Where(item => item.Actor == ruleId.ToString() && item.Feedback == "confirmed")
                    .OrderBy(item => item.Value).ToListAsync(token);
                if (audit.Count >= expected)
                {
                    return audit;
                }

                await Task.Delay(50, token);
            }
        }

        SimulatedPointDriver driver = new();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        ILoggerFactory logs = provider.GetRequiredService<ILoggerFactory>();
        using ModbusDriver modbus = new();
        using EquipmentControlService control = new(scopes, configuration, driver, modbus, new BacnetDriver(TimeProvider.System), TimeProvider.System,
            new TestRunPermit(), logs.CreateLogger<EquipmentControlService>());
        using EquipmentInterlockWorker worker = new(scopes, control, configuration, TimeProvider.System,
            new TestRunPermit(), progress, readings, logs.CreateLogger<EquipmentInterlockWorker>());
        InterlockService interlocks = new(database, new InterlockTargets(database, configuration), new FailingAlarms());
        // 來源大於 9 且小於 20 時寫入動作點位
        static JsonElement Definition(Guid source, params (Guid Point, double Value)[] actions) => JsonSerializer.SerializeToElement(
            JsonNode.Parse(RuleDefinition.Write(new RuleGraph(
                [
                    new("p", new PointNode(source.ToString()), 0, 0),
                    new("gt", new CompareNode("gt", 9), 0, 0),
                    new("lt", new CompareNode("lt", 20), 0, 0),
                    new("and", new AndNode(), 0, 0),
                    .. actions.Select((action, index) =>
                        new RuleNode($"a{index}", new ActionNode(action.Point.ToString(), false, action.Value, null), 0, 0)),
                ],
                [
                    new("p", "gt"), new("p", "lt"), new("gt", "and"), new("lt", "and"),
                    .. actions.Select((_, index) => new RuleEdge("and", $"a{index}")),
                ])))!.AsObject().With("name", "連動 " + source.ToString()[..8]));

        // 等背景工作取得起始狀態（即時狀態寫入）後才改變輸入
        async Task BaselineAsync()
        {
            while (!await database.Set<EquipmentInterlockRule>().AsNoTracking()
                .AnyAsync(item => item.Id == ruleId && item.RuntimeStateJson != null, token))
            {
                await Task.Delay(50, token);
            }
        }

        // 存草稿、發布，再依需要啟用
        async Task SaveAsync(int revision, bool enabled, JsonElement definition)
        {
            Assert.Equal(OperationStatus.Completed, (await interlocks.SaveDraftAsync(ruleId, revision, definition, token)).Status);
            Assert.Equal(OperationStatus.Created, (await interlocks.PublishAsync(ruleId, revision + 1, token)).Status);
            Assert.Equal(OperationStatus.Completed, (await interlocks.SetEnabledAsync(ruleId, revision + 2, enabled, null, token)).Status);
        }

        await SampleAsync(0);
        await SaveAsync(0, true, Definition(source, (first, 1), (second, 2)));
        // 排在前後的規則產生警報時失敗，不得影響其他規則的控制
        Guid[] failing = [Guid.Parse("00000000" + ruleId.ToString()[8..]), Guid.Parse("ffffffff" + ruleId.ToString()[8..])];
        foreach (Guid id in failing)
        {
            JsonElement definition = JsonSerializer.SerializeToElement(JsonNode.Parse(RuleDefinition.Write(new RuleGraph(
                [
                    new("p", new PointNode(source.ToString()), 0, 0),
                    new("gt", new CompareNode("gt", 9), 0, 0),
                    new("n", new NotifyNode("一般", "無法寫入"), 0, 0),
                ],
                [new("p", "gt"), new("gt", "n")])))!.AsObject().With("name", $"失敗 {id:N}"[..20]));
            Assert.Equal(OperationStatus.Completed, (await interlocks.SaveDraftAsync(id, 0, definition, token)).Status);
            Assert.Equal(OperationStatus.Created, (await interlocks.PublishAsync(id, 1, token)).Status);
            Assert.Equal(OperationStatus.Completed, (await interlocks.SetEnabledAsync(id, 2, true, null, token)).Status);
        }
        await control.StartAsync(token);
        await worker.StartAsync(token);
        try
        {
            await BaselineAsync();
            await SampleAsync(11);
            List<EquipmentControlAudit> audit = await AuditAsync(2);
            Assert.True(audit.Select(item => item.PointId).SequenceEqual([first, second]));
            Assert.True(audit.All(item => item.Source == "Interlock" && item.Outcome == "written"));
            Assert.True(await driver.ReadAsync("first", token) == 1 && await driver.ReadAsync("second", token) == 2);
            await Task.Delay(1100, token);
            Assert.True((await AuditAsync(2)).Count == 2);
            await SaveAsync(3, true, Definition(source, (second, 3)));
            // 改版時條件已成立只作為起始狀態，不補送
            await BaselineAsync();
            await Task.Delay(1100, token);
            Assert.True((await AuditAsync(2)).Count == 2);
            await SampleAsync(0);
            await Task.Delay(1100, token);
            await SampleAsync(11);
            Assert.True((await AuditAsync(3))[^1].Value == 3);
            Assert.Equal(OperationStatus.Completed, (await interlocks.SetEnabledAsync(ruleId, 5, false, null, token)).Status);
            await SampleAsync(0);
            await Task.Delay(600, token);
            await SampleAsync(12);
            await Task.Delay(1100, token);
            Assert.True((await AuditAsync(3)).Count == 3);

            EquipmentControlAudit[] conflict = await Task.WhenAll(
                control.ExecuteAsync(new EquipmentControlRequest(first, 4, "fixture-schedule", EquipmentCommandSource.Schedule), token),
                control.ExecuteAsync(new EquipmentControlRequest(first, 5, operatorName, EquipmentCommandSource.Manual), token),
                control.ExecuteAsync(new EquipmentControlRequest(first, 6, "fixture-rule", EquipmentCommandSource.Interlock), token));
            Assert.True(conflict.Select(item => item.Source).SequenceEqual(["Schedule", "Manual", "Interlock"]));
            // 依受理順序都執行，最後一次為準：先受理者記錄覆蓋者
            Assert.True(conflict.All(item => item.Outcome == "written" && item.ExecutedAt is not null && item.Feedback == "confirmed"));
            EquipmentControlAudit[] stored = await database.Set<EquipmentControlAudit>().AsNoTracking()
                .Where(item => item.PointId == first && item.AcceptedAt >= conflict[0].AcceptedAt)
                .OrderBy(item => item.AcceptedAt).ToArrayAsync(token);
            Assert.Equal([conflict[1].Id, conflict[2].Id, null], stored.Select(item => item.OverriddenById));
            Assert.True(await driver.ReadAsync("first", token) == 6);
        }
        finally
        {
            await worker.StopAsync(CancellationToken.None);
            await database.Set<EquipmentInterlockRule>().Where(item => failing.Contains(item.Id))
                .ExecuteDeleteAsync(CancellationToken.None);
            await control.StopAsync(CancellationToken.None);
        }
    }

    private sealed class FailingAlarms : IAutomationAlarms
    {
        public Task RaiseAsync(AutomationAlarm alarm, CancellationToken token) =>
            throw new InvalidOperationException("警報無法寫入");

        public Task RecoverAsync(Guid alarmRuleId, CancellationToken token) => Task.CompletedTask;
        public Task RecoverExceptAsync(IReadOnlyCollection<Guid> alarmRuleIds, CancellationToken token) => Task.CompletedTask;
        public Task RemoveRulesAsync(Guid automationRuleId, CancellationToken token) => Task.CompletedTask;
        public Task PublishRemovedAsync() => Task.CompletedTask;
    }
}

internal static class JsonObjectExtensions
{
    public static JsonObject With(this JsonObject json, string key, string value)
    {
        json[key] = value;
        return json;
    }
}
