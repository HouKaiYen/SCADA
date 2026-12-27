using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>判斷結果的處理：警報動作、操作紀錄、震盪暫停與即時狀態寫入。</summary>
internal sealed partial class EquipmentInterlockWorker
{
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
            await alarms.RaiseAsync(Alarm(rule, graph, PausedKey, AlarmLevels.Normal, "連動規則暫停：" + rule.Name), token);
        }
    }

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

    /// <summary>暫停警報的識別鍵；含空白以免與節點識別碼相同。</summary>
    private const string PausedKey = "paused by oscillation";

    private static AutomationAlarm Alarm(EquipmentInterlockRule rule, RuleGraph graph, string nodeId, string level, string text)
    {
        RuleNodeConfig[] configs = [.. graph.Nodes.Select(node => node.Config)];
        return new(AlarmRuleId(rule.Id, nodeId), rule.Id, rule.Name, level, text,
            RuleSnapshot.Ids(configs.OfType<ActionNode>().Select(node => node.PointId)
                .Concat(configs.OfType<PointNode>().Select(node => node.PointId))
                .Concat(configs.OfType<AlarmNode>().Where(node => node.Source == "point").Select(node => node.Id))),
            RuleSnapshot.Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "group").Select(node => node.Id)));
    }

    private static Guid AlarmRuleId(Guid ruleId, string nodeId) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes($"{ruleId:N}/{nodeId}")).AsSpan(0, 16));
}
