using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 每 500 毫秒判斷啟用中的連動規則，結果改變時送出控制、產生或恢復連動警報。
/// 啟用、改版與伺服器啟動後的第一次已知結果只作為起始狀態，不補送。
/// </summary>
internal sealed partial class EquipmentInterlockWorker(IServiceScopeFactory scopes, IEquipmentControl control,
    IConfiguration configuration, TimeProvider clock, IRunPermit permit, ISamplingProgress sampling, CurrentReadings readings,
    ILogger<EquipmentInterlockWorker> logger) : BackgroundService
{
    private readonly Dictionary<Guid, Running> running = [];
    // 背景判斷與按下按鍵共用執行狀態，一次只有一方
    private readonly SemaphoreSlim gate = new(1, 1);
    private bool cleared;

    /// <summary>時間條件與虛擬按鍵、警報變更的檢查間隔；讀值改變時由採集通知，不等待這個間隔。</summary>
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(500);

    /// <summary>設定沒有變更時共用的規則與引用對象。</summary>
    private sealed record Loaded(bool Paused, List<EquipmentInterlockRule> Active, RuleReferences References);

    private readonly DataWatch watch = new(clock);
    private readonly ReadingWatch inputs = new(readings, clock, Interval);
    private Loaded? loaded;
    private ActiveAlarms? activeAlarms;
    private IReadOnlyDictionary<Guid, double>? judged;

    protected override async Task ExecuteAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            Task next = sampling.NextRound;
            try
            {
                await PollAsync(token);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                watch.Reset();
                inputs.Reset();
                LogProcessingFailed(logger, error);
            }

            await next.WaitAsync(Interval, clock, token).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    public override void Dispose()
    {
        gate.Dispose();
        base.Dispose();
    }

    private async Task PollAsync(CancellationToken token)
    {
        ActivationPlan plan = new();
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        HashSet<Guid>? alarmRules;
        await gate.WaitAsync(token);
        try
        {
            alarmRules = await DecideAsync(database, scope.ServiceProvider.GetRequiredService<IAutomationAlarms>(), plan, token);
        }
        finally
        {
            gate.Release();
        }

        // 已決定的控制先送出，不受後續警報處理影響
        await Task.WhenAll(plan.Commands.Select(command => control.ExecuteAsync(command, token)));
        if (alarmRules is not null)
        {
            // 已暫停規則的系統警報在重新啟用前保留；判斷後才讀取，才包含這一次剛暫停的規則
            alarmRules.UnionWith((await database.Set<EquipmentInterlockRule>().AsNoTracking()
                .Where(rule => rule.PausedReason != null).Select(rule => rule.Id).ToListAsync(token))
                .Select(id => InterlockAlarmRules.AlarmRuleId(id, InterlockAlarmRules.PausedKey)));
            await scope.ServiceProvider.GetRequiredService<IAutomationAlarms>().RecoverExceptAsync(alarmRules, token);
        }
    }

    /// <summary>
    /// 判斷輸入有變化的規則，以及有時間條件的規則。設定剛重讀時回傳仍要保留的連動警報，其餘的由呼叫端恢復；
    /// 總開關暫停、試用結束或尚未完成任何一輪採集時不判斷。
    /// </summary>
    private async Task<HashSet<Guid>?> DecideAsync(ScadaDbContext database, IAutomationAlarms alarms, ActivationPlan plan,
        CancellationToken token)
    {
        DbSet<EquipmentInterlockRule> rules = database.Set<EquipmentInterlockRule>();
        if (!cleared)
        {
            // 前一次執行留下的即時狀態不再成立
            await rules.ExecuteUpdateAsync(setters => setters.SetProperty(rule => rule.RuntimeStateJson, (string?)null), token);
            cleared = true;
        }

        if (permit.Allowed && sampling.LastRound is null)
        {
            // 啟動後還沒有任何讀值
            return null;
        }

        SamplingRound? round = sampling.LastRound;
        if (permit.Allowed && loaded is not null && judged is not null && inputs.IsUnchanged(round, loaded.References.PointIds))
        {
            return null;
        }

        DataChanges changes = await watch.CheckAsync(database, token);
        bool reloaded = changes.Settings || loaded is null;
        if (reloaded)
        {
            loaded = null;
            loaded = await LoadAsync(database, token);
        }

        // 試用結束或總開關暫停時丟棄執行狀態，恢復後以當下結果為起始狀態；已發生的連動警報保留
        if (!permit.Allowed || loaded!.Paused)
        {
            if (running.Count > 0)
            {
                await rules.Where(rule => rule.RuntimeStateJson != null)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(rule => rule.RuntimeStateJson, (string?)null), token);
                running.Clear();
            }
            judged = null;
            return null;
        }

        Track(loaded.Active);
        if (reloaded || changes.Alarms || activeAlarms is null)
        {
            activeAlarms = null;
            activeAlarms = await ActiveAlarms.LoadAsync(database, loaded.References, token);
            judged = null;
        }

        inputs.Judged(round, loaded.References.PointIds);
        IReadOnlyDictionary<Guid, double> values = RuleSnapshot.ValuesOf(loaded.References, readings);
        if (sampling.LastRound is null)
        {
            // 取讀值期間停止採集：讀值可能已改成停用
            return null;
        }

        bool changed = judged is null || judged.Count != values.Count
            || values.Any(item => !judged.TryGetValue(item.Key, out double before) || before != item.Value);
        // 中途失敗時不留下已判斷的紀錄，下次全部重新判斷
        judged = null;
        RuleSnapshot snapshot = new(loaded.References, activeAlarms, values);
        DateTimeOffset now = TimeZoneInfo.ConvertTime(clock.GetUtcNow(), ScheduleDefinitionRules.SiteTimeZone(configuration));
        Context context = new(database, alarms, token);
        List<(EquipmentInterlockRule Rule, RuleDispatch Dispatch)> fired = [];
        bool failed = false;
        foreach (EquipmentInterlockRule rule in loaded.Active.Where(rule =>
            running.TryGetValue(rule.Id, out Running? entry) && (changed || entry.Timed)))
        {
            try
            {
                await EvaluateAsync(context, rule, snapshot, now, fired);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                // 單一規則失敗不影響其他規則；未存入的紀錄不可帶到下一條規則
                failed = true;
                database.ChangeTracker.Clear();
                LogRuleFailed(logger, error, rule.Id);
            }
        }

        foreach ((EquipmentInterlockRule rule, RuleDispatch dispatch) in fired)
        {
            try
            {
                await ExpandAsync(context, rule, dispatch, new(EquipmentCommandSource.Interlock), 0, plan);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                database.ChangeTracker.Clear();
                LogRuleFailed(logger, error, rule.Id);
            }
        }

        try
        {
            await SaveStatusesAsync(database, token);
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            // 已決定的控制仍要送出；即時狀態下次再寫入
            failed = true;
            LogProcessingFailed(logger, error);
        }

        judged = failed ? null : values;
        return reloaded ? [.. running.SelectMany(item => item.Value.Graph.Nodes
            .Where(node => node.Config is NotifyNode { Level: not null }).Select(node => InterlockAlarmRules.AlarmRuleId(item.Key, node.Id)))] : null;
    }

    private async Task<Loaded> LoadAsync(ScadaDbContext database, CancellationToken token)
    {
        bool paused = await database.Set<AutomationSetting>().AnyAsync(item => item.Paused, token);
        List<EquipmentInterlockRule> active = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .Where(rule => rule.Enabled && rule.DefinitionJson != null).OrderBy(rule => rule.Id).ToListAsync(token);
        Track(active);
        // 即時狀態被其他操作清除的規則要重新寫入
        foreach (EquipmentInterlockRule rule in active.Where(rule => rule.RuntimeStateJson is null))
        {
            if (running.TryGetValue(rule.Id, out Running? entry))
            {
                entry.SavedStatus = null;
            }
        }

        return new(paused, active, await RuleReferences.LoadAsync(database, [.. running.Values.Select(item => item.Graph)], token));
    }

    /// <summary>停用或改版的規則丟棄執行狀態，新啟用者建立。</summary>
    private void Track(List<EquipmentInterlockRule> active)
    {
        Dictionary<Guid, int> versions = active.ToDictionary(rule => rule.Id, rule => rule.RunVersion);
        foreach (Guid stale in running.Where(item => !versions.TryGetValue(item.Key, out int version)
            || version != item.Value.Version).Select(item => item.Key).ToList())
        {
            running.Remove(stale);
        }

        foreach (EquipmentInterlockRule rule in active.Where(rule => !running.ContainsKey(rule.Id)))
        {
            try
            {
                running[rule.Id] = new Running(rule.RunVersion, rule.ReadGraph());
            }
            catch (JsonException error)
            {
                LogUnreadableRule(logger, error, rule.Id);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment interlock processing failed.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Error, Message = "Interlock rule {RuleId} could not be processed.")]
    private static partial void LogRuleFailed(ILogger logger, Exception error, Guid ruleId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Interlock rule {RuleId} has an unreadable definition.")]
    private static partial void LogUnreadableRule(ILogger logger, Exception error, Guid ruleId);
}
