using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>把控制紀錄組成操作紀錄的文字；看不到的對象不列出。</summary>
internal static class ControlOperationRecords
{
    public static async Task<IEnumerable<OperationRecord>> ReadAsync(ScadaDbContext database, InterlockTargets targets,
        List<EquipmentControlAudit> items, string[]? visible, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        Guid[] points = [.. items.Where(item => item.TargetKind != "rule").Select(item => item.PointId).Distinct()];
        ControlTargetTexts texts = await ControlTargetTexts.LoadAsync(database, points, token);
        Guid[] ruleIds = [.. items.Where(item => item.TargetKind == "rule").Select(item => item.PointId).Distinct()];
        List<EquipmentInterlockRule> rules = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .Where(rule => ruleIds.Contains(rule.Id)).ToListAsync(token);
        HashSet<Guid> visibleRules = await targets.VisibleAsync(rules, visible, token);

        Dictionary<Guid, VirtualButton> buttons = await database.Set<VirtualButton>().AsNoTracking()
            .Where(button => points.Contains(button.Id)).ToDictionaryAsync(button => button.Id, token);
        Dictionary<Guid, string> groups = await database.Set<ControlGroup>().AsNoTracking()
            .Where(group => points.Contains(group.Id)).ToDictionaryAsync(group => group.Id, group => group.Name, token);

        return items.Select(item =>
        {
            bool rule = item.TargetKind == "rule";
            ControlTargetTexts.Card? card = rule ? null : texts.CardOf(item.PointId);
            VirtualButton? button = item.TargetKind == VirtualTargets.ButtonKind ? buttons.GetValueOrDefault(item.PointId) : null;
            string? subsystem = button?.SubsystemId ?? card?.SubsystemId;
            // 不屬於任何子系統（或已刪除）的對象只有不受限的帳號看得到
            bool allowed = visible is null || (rule ? visibleRules.Contains(item.PointId)
                : subsystem is not null && visible.Contains(subsystem));
            if (!allowed || (named is not null && rule))
            {
                return null;
            }

            string source = SourceCode(item.Source);
            string target = rule ? item.SourceName ?? Deleted(item.PointId)
                : item.TargetKind == VirtualTargets.ButtonKind ? ButtonTarget(button?.Name ?? Deleted(item.PointId))
                : item.TargetKind == VirtualTargets.GroupKind
                    ? GroupTarget(groups.GetValueOrDefault(item.PointId) ?? Deleted(item.PointId))
                : texts.Target(item.PointId);
            string? text = item.TargetKind switch
            {
                VirtualTargets.ButtonKind => button?.Kind == VirtualButtonKinds.Switch ? item.Value == 1 ? "開" : "關" : "按下",
                VirtualTargets.GroupKind => "套用",
                _ => texts.Value(item)
            };
            string action = rule ? item.Outcome == "written" ? "log" : "rule"
                : item.TargetKind is VirtualTargets.ButtonKind or VirtualTargets.GroupKind ? "control" : item.TargetKind;
            bool notExecuted = item.Outcome == "skipped";
            string result = notExecuted ? item.Reason == ControlReasons.Missed ? "missed" : "skipped"
                : item.Reason == ControlReasons.TimedOut || item.Feedback == "timeout" ? "timeout"
                : item.Outcome == "written" ? "success" : "failed";
            string actor = named is null ? item.SourceName ?? item.Actor : source switch
            {
                "schedule" => item.ScheduleId is Guid id && named.Contains(id) ? item.SourceName ?? "排程" : "排程",
                "rule" => "連動",
                "loadShedding" => "需量卸載",
                _ => item.Actor
            };
            return new OperationRecord(item.Id, item.AcceptedAt, source, actor, target, action,
                rule || item.TargetKind == EquipmentControlService.ReleaseKind ? null : item.Value, text, result, item.Reason, named is null && item.TargetKind is not ("control" or "arming") ? item.Detail : null,
                source == "schedule" && notExecuted ? item.AcceptedAt : null, subsystem, card?.EquipmentId);
        }).OfType<OperationRecord>();
    }

    /// <summary>控制紀錄的來源代碼。</summary>
    internal static string SourceCode(string source) =>
        source switch { "Schedule" => "schedule", "Interlock" => "rule", "LoadShedding" => "loadShedding", _ => "manual" };

    internal static string ButtonTarget(string name) => $"虛擬按鍵－{name}";
    internal static string GroupTarget(string name) => $"群組－{name}";
    private static string Deleted(Guid id) => AuditTargetNames.Deleted(id);
}
