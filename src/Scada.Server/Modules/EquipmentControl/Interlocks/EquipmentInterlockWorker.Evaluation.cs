using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>單一規則的條件判斷：執行狀態、即時狀態內容，以及執行動作前的震盪與版本檢查。</summary>
internal sealed partial class EquipmentInterlockWorker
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
            await alarms.RecoverAsync(InterlockAlarmRules.AlarmRuleId(rule.Id, baseline.NodeId), token);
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
}
