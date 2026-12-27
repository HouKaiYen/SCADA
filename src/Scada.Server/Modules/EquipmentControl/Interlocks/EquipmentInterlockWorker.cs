using Scada.Server.Modules.Alarms.Detection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Licensing;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 每 500 毫秒判斷啟用中的連動規則，結果改變時送出控制、產生或恢復連動警報。
/// 啟用、改版與伺服器啟動後的第一次已知結果只作為起始狀態，不補送。
/// </summary>
internal sealed partial class EquipmentInterlockWorker(IServiceScopeFactory scopes, IEquipmentControl control,
    IConfiguration configuration, TimeProvider clock, IRunPermit permit, ISamplingProgress sampling, CurrentReadings readings,
    ILogger<EquipmentInterlockWorker> logger) : BackgroundService
{
    private static readonly JsonSerializerOptions StatusOptions = new(JsonSerializerDefaults.Web);

    private sealed class Running(int version, RuleGraph graph)
    {
        public int Version { get; } = version;
        public bool Available { get; set; }
        public bool Invalid { get; set; }
        public RuleGraph Graph { get; } = graph;
        public RuleRuntime Runtime { get; set; } = new(graph);
        public string? Status { get; set; }

        /// <summary>已寫入資料庫的即時狀態。</summary>
        public string? SavedStatus { get; set; }
        public OscillationGuard Guard { get; } = new();

        /// <summary>結果會隨時間改變，輸入沒有變化時仍要判斷。</summary>
        public bool Timed { get; } = graph.Nodes.Any(node => node.Config is TimeNode or SustainNode or OffDelayNode);
    }

    private sealed record Status(Dictionary<string, object?> Results, Dictionary<string, int> Remaining, string? Reason);

    /// <summary>暫停警報的識別鍵；含空白以免與節點識別碼相同。</summary>
    private const string PausedKey = "paused by oscillation";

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
                .Select(id => AlarmRuleId(id, PausedKey)));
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
            .Where(node => node.Config is NotifyNode { Level: not null }).Select(node => AlarmRuleId(item.Key, node.Id)))] : null;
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

    /// <summary>判斷一條規則；要做的動作加入 fired。</summary>
    private async Task EvaluateAsync(Context context, EquipmentInterlockRule rule, RuleSnapshot snapshot, DateTimeOffset now,
        List<(EquipmentInterlockRule Rule, RuleDispatch Dispatch)> fired)
    {
        (ScadaDbContext database, IAutomationAlarms alarms, CancellationToken token) = context;
        if (!running.TryGetValue(rule.Id, out Running? entry))
        {
            return;
        }

        if (!snapshot.Refers(entry.Graph))
        {
            // 對象恢復後重新取得起始狀態
            entry.Runtime = new RuleRuntime(entry.Graph);
            if (!entry.Invalid)
            {
                entry.Invalid = true;
                await LogAsync(database, rule, "skipped", ControlReasons.InvalidTarget, null, token);
            }

            Report(entry, new([], [], "對象無效"));
            return;
        }

        RuleStep step = entry.Runtime.Step(new RuleInputs(snapshot.Point, snapshot.Alarm, now));
        Status status = Describe(entry.Graph, step, snapshot);
        Report(entry, status);
        entry.Invalid = false;
        // 只在輸入由可用變為不可用時記錄一次；啟用或重啟時尚未取樣不算
        if (status.Reason is null)
        {
            entry.Available = true;
        }
        else if (entry.Available)
        {
            entry.Available = false;
            await LogAsync(database, rule, "skipped", ControlReasons.InputUnavailable, status.Reason, token);
        }

        foreach (RuleNotice baseline in step.Baselines.Where(item => item.Level is not null && !item.OnTrue))
        {
            await alarms.RecoverAsync(AlarmRuleId(rule.Id, baseline.NodeId), token);
        }

        if (step.Dispatches.Count == 0 && step.Notices.Count == 0)
        {
            return;
        }

        if (!await TriggerAsync(context, rule, entry))
        {
            return;
        }

        fired.AddRange(step.Dispatches.Select(item => (rule, item)));
        await ApplyNoticesAsync(context, rule, entry, step.Notices);
    }

    /// <summary>規則要執行動作：超過震盪上限時暫停規則；讀取規則之後才被停用或改版時不執行。</summary>
    private async Task<bool> TriggerAsync(Context context, EquipmentInterlockRule rule, Running entry)
    {
        (ScadaDbContext database, IAutomationAlarms alarms, CancellationToken token) = context;
        if (!entry.Guard.TryRecord(clock.GetUtcNow()))
        {
            await PauseAsync(database, alarms, rule, entry.Graph, token);
            await LogAsync(database, rule, "skipped", ControlReasons.Oscillation, null, token);
            return false;
        }

        return await database.Set<EquipmentInterlockRule>()
            .Where(item => item.Id == rule.Id && item.Enabled && item.RunVersion == rule.RunVersion)
            .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.LastTriggeredAt, clock.GetUtcNow()), token) == 1;
    }

    private async Task ApplyNoticesAsync(Context context, EquipmentInterlockRule rule, Running entry,
        IReadOnlyList<RuleNotice> notices)
    {
        (ScadaDbContext database, IAutomationAlarms alarms, CancellationToken token) = context;
        foreach (RuleNotice notice in notices)
        {
            if (notice.Level is not string level)
            {
                // 只寫操作紀錄的動作
                if (notice.OnTrue)
                {
                    await LogAsync(database, rule, "written", null, notice.Text, token);
                }

                continue;
            }

            if (notice.OnTrue)
            {
                await alarms.RaiseAsync(Alarm(rule, entry.Graph, notice.NodeId, level, notice.Text), token);
            }
            else
            {
                await alarms.RecoverAsync(AlarmRuleId(rule.Id, notice.NodeId), token);
            }
        }
    }

    /// <summary>寫入規則本身的操作紀錄（紀錄動作與未執行原因），不產生警報。</summary>
    private async Task LogAsync(ScadaDbContext database, EquipmentInterlockRule rule, string outcome, string? reason,
        string? detail, CancellationToken token)
    {
        database.Add(new EquipmentControlAudit(Guid.NewGuid(), rule.Id, rule.Id.ToString(),
            nameof(EquipmentCommandSource.Interlock), 0, clock.GetUtcNow())
        {
            TargetKind = "rule",
            SourceName = rule.Name,
            Outcome = outcome,
            Reason = reason,
            Detail = detail
        });
        await database.SaveChangesAsync(token);
    }

    /// <summary>超過震盪上限：停用規則（修訂號遞增）、記錄原因並發出系統警報，本次動作不執行。</summary>
    private static async Task PauseAsync(ScadaDbContext database, IAutomationAlarms alarms, EquipmentInterlockRule rule,
        RuleGraph graph, CancellationToken token)
    {
        int paused = await database.Set<EquipmentInterlockRule>()
            .Where(item => item.Id == rule.Id && item.Enabled && item.RunVersion == rule.RunVersion)
            .ExecuteUpdateAsync(setters => setters.SetProperty(item => item.Enabled, false)
                .SetProperty(item => item.Revision, item => item.Revision + 1)
                .SetProperty(item => item.RunVersion, item => item.RunVersion + 1)
                .SetProperty(item => item.PausedReason, "1 分鐘內執行超過 10 次，已自動暫停"), token);
        if (paused == 1)
        {
            await alarms.RaiseAsync(Alarm(rule, graph, PausedKey, "一般", "連動規則暫停：" + rule.Name), token);
        }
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

    private static Status Describe(RuleGraph graph, RuleStep step, RuleSnapshot snapshot)
    {
        string[] unavailable = snapshot.Unavailable(graph, step.Results);
        return new(
            step.Results.ToDictionary(item => item.Key, item => item.Value.Truth is bool truth ? truth : (object?)item.Value.Number),
            step.Results.Where(item => item.Value.Remaining is not null)
                .ToDictionary(item => item.Key, item => item.Value.Remaining!.Value),
            unavailable.Length == 0 ? null : "輸入資料不可用：" + string.Join('、', unavailable));
    }

    private static void Report(Running entry, Status status) => entry.Status = JsonSerializer.Serialize(status, StatusOptions);

    /// <summary>一次寫入本輪改變的即時狀態；已改版的規則不寫。</summary>
    private async Task SaveStatusesAsync(ScadaDbContext database, CancellationToken token)
    {
        KeyValuePair<Guid, Running>[] changed = [.. running.Where(item => item.Value.Status != item.Value.SavedStatus)];
        if (changed.Length == 0)
        {
            return;
        }

        Guid[] ids = [.. changed.Select(item => item.Key)];
        int[] versions = [.. changed.Select(item => item.Value.Version)];
        string[] statuses = [.. changed.Select(item => item.Value.Status!)];
        await database.Database.ExecuteSqlAsync($"""
            UPDATE scada_equipment_interlock_rules AS rule SET "RuntimeStateJson" = changed.status::jsonb
            FROM unnest({ids}, {versions}, {statuses}) AS changed(id, version, status)
            WHERE rule."Id" = changed.id AND rule."RunVersion" = changed.version
            """, token);
        foreach ((_, Running entry) in changed)
        {
            entry.SavedStatus = entry.Status;
        }
    }

    private static AutomationAlarm Alarm(EquipmentInterlockRule rule, RuleGraph graph, string nodeId, string level, string text)
    {
        RuleNodeConfig[] configs = [.. graph.Nodes.Select(node => node.Config)];
        return new(AlarmRuleId(rule.Id, nodeId), rule.Id, rule.Name, level, text,
            RuleSnapshot.Ids(configs.OfType<ActionNode>().Select(node => node.PointId)
                .Concat(configs.OfType<PointNode>().Select(node => node.PointId))
                .Concat(configs.OfType<AlarmNode>().Where(node => node.Source == "point").Select(node => node.Id))),
            RuleSnapshot.Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "group").Select(node => node.Id)));
    }

    internal static Guid AlarmRuleId(Guid ruleId, string nodeId) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes($"{ruleId:N}/{nodeId}")).AsSpan(0, 16));

    [LoggerMessage(Level = LogLevel.Error, Message = "Equipment interlock processing failed.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Error, Message = "Interlock rule {RuleId} could not be processed.")]
    private static partial void LogRuleFailed(ILogger logger, Exception error, Guid ruleId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Interlock rule {RuleId} has an unreadable definition.")]
    private static partial void LogUnreadableRule(ILogger logger, Exception error, Guid ruleId);
}
