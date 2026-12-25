using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>
/// 一筆操作紀錄。Action 為控制（control、arming）、紀錄文字（log）、規則未執行（rule）或受稽核的操作代碼；
/// Value 與 ValueText 只有控制有值。按下虛擬按鍵與套用控制群組也列為控制（control）。
/// </summary>
internal sealed record OperationRecord(Guid Id, DateTimeOffset At, string Source, string Actor, string Target,
    string Action, double? Value, string? ValueText, string Result, string? Reason, string? Detail,
    DateTimeOffset? ScheduledAt, string? SubsystemId, Guid? EquipmentId);

internal sealed record OperationPage(IReadOnlyList<OperationRecord> Items, string? Next);

internal sealed record OperationFilter(DateTimeOffset? From, DateTimeOffset? To, string? Source, string? Result, string? Text,
    string? Subsystem, Guid? Equipment);

/// <summary>分頁位置：上一頁最後一筆的時間與識別碼。</summary>
internal sealed record OperationCursor(DateTimeOffset At, Guid Id)
{
    public override string ToString() => $"{At.UtcTicks}_{Id:N}";

    public static OperationCursor? Parse(string value)
    {
        string[] parts = value.Split('_');
        return parts.Length == 2 && long.TryParse(parts[0], out long ticks) && ticks >= 0
            && ticks <= DateTimeOffset.MaxValue.UtcTicks && Guid.TryParseExact(parts[1], "N", out Guid id)
                ? new(new DateTimeOffset(ticks, TimeSpan.Zero), id) : null;
    }

    /// <summary>排序在本位置之後（較舊）；同時間依識別碼由大到小，與資料庫 uuid 排序一致。</summary>
    public bool Precedes(DateTimeOffset at, Guid id) =>
        at < At || (at == At && string.CompareOrdinal(id.ToString("N"), Id.ToString("N")) < 0);
}

internal sealed class OperationLogQuery(ScadaDbContext database, InterlockTargets targets, IConfiguration configuration)
{
    private const int Batch = 500;

    /// <summary>列入操作紀錄的受稽核操作；其他操作屬於「設定變更」。</summary>
    private static readonly string[] Operations =
    [
        "schedule.publish", "schedule.enable", "schedule.disable", "schedule.delete",
        "control.interlock-publish", "control.interlock-enable", "control.interlock-disable", "control.interlock-delete",
        "control.interlock-pause-all", "control.interlock-resume-all", "alarm.acknowledge"
    ];

    /// <summary>
    /// <paramref name="named"/> 有值代表訪客：只列控制紀錄（不含稽核操作與連動規則紀錄），
    /// 只顯示其中這些排程的名稱，連動名稱與內部說明不回傳。
    /// </summary>
    public async Task<OperationPage> ListAsync(OperationFilter filter, OperationCursor? cursor, int limit,
        string[]? visible, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        List<OperationRecord> found = [];
        while (true)
        {
            List<EquipmentControlAudit> commands = await CommandsAsync(filter, cursor, token);
            List<AuditEvent> events = named is null ? await EventsAsync(filter, cursor, token) : [];
            // 某一來源還有更舊的資料時，只能處理到它這批最舊的位置，合併後才不漏筆
            OperationCursor? floor = new OperationCursor?[]
                {
                    commands.Count == Batch ? new(commands[^1].AcceptedAt, commands[^1].Id) : null,
                    events.Count == Batch ? new(events[^1].OccurredAt, events[^1].Id) : null
                }
                .OfType<OperationCursor>().OrderByDescending(item => item.At).ThenByDescending(item => item.Id.ToString("N"))
                .FirstOrDefault();
            bool Ready(DateTimeOffset at, Guid id) => (cursor is null || cursor.Precedes(at, id))
                && (floor is null || !floor.Precedes(at, id));
            List<OperationRecord> records =
            [
                .. await ControlRecordsAsync(
                    [.. commands.Where(item => Ready(item.AcceptedAt, item.Id))], visible, named, token),
                .. await EventRecordsAsync(
                    [.. events.Where(item => Ready(item.OccurredAt, item.Id))], visible, token)
            ];
            found.AddRange(records.Where(item => Matches(item, filter))
                .OrderByDescending(item => item.At).ThenByDescending(item => item.Id.ToString("N")));
            if (found.Count > limit)
            {
                OperationRecord last = found[limit - 1];
                return new(found[..limit], new OperationCursor(last.At, last.Id).ToString());
            }

            if (floor is null)
            {
                return new(found, null);
            }

            cursor = floor;
        }
    }

    private static bool Matches(OperationRecord item, OperationFilter filter) =>
        (filter.Source is null || item.Source == filter.Source)
        && (filter.Result is null || item.Result == filter.Result)
        && (filter.Subsystem is null || item.SubsystemId == filter.Subsystem)
        && (filter.Equipment is null || item.EquipmentId == filter.Equipment)
        && (filter.Text is null || item.Actor.Contains(filter.Text, StringComparison.OrdinalIgnoreCase)
            || item.Target.Contains(filter.Text, StringComparison.OrdinalIgnoreCase));

    private async Task<List<EquipmentControlAudit>> CommandsAsync(OperationFilter filter, OperationCursor? cursor,
        CancellationToken token)
    {
        DateTimeOffset? upper = cursor?.At;
        return await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => item.Outcome != "pending" && (filter.From == null || item.AcceptedAt >= filter.From)
                && (filter.To == null || item.AcceptedAt < filter.To) && (upper == null || item.AcceptedAt <= upper))
            .OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id).Take(Batch).ToListAsync(token);
    }

    private async Task<List<AuditEvent>> EventsAsync(OperationFilter filter, OperationCursor? cursor, CancellationToken token)
    {
        DateTimeOffset? upper = cursor?.At;
        return await database.Set<AuditEvent>().AsNoTracking()
            .Where(item => Operations.Contains(item.Operation) && (filter.From == null || item.OccurredAt >= filter.From)
                && (filter.To == null || item.OccurredAt < filter.To) && (upper == null || item.OccurredAt <= upper))
            .OrderByDescending(item => item.OccurredAt).ThenByDescending(item => item.Id).Take(Batch).ToListAsync(token);
    }

    private async Task<IEnumerable<OperationRecord>> ControlRecordsAsync(List<EquipmentControlAudit> items, string[]? visible,
        IReadOnlySet<Guid>? named, CancellationToken token)
    {
        Guid[] points = [.. items.Where(item => item.TargetKind != "rule").Select(item => item.PointId).Distinct()];
        var cards = await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where points.Contains(card.PointId)
            select new { card.PointId, card.OffText, card.OnText, EquipmentId = equipment.Id, equipment.Name, equipment.SubsystemId })
            .ToDictionaryAsync(row => row.PointId, token);
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking().Where(point => points.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => points.Contains(state.PointId)).ToListAsync(token)).ToLookup(state => state.PointId);
        Guid[] ruleIds = [.. items.Where(item => item.TargetKind == "rule").Select(item => item.PointId).Distinct()];
        List<EquipmentInterlockRule> rules = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .Where(rule => ruleIds.Contains(rule.Id)).ToListAsync(token);
        HashSet<Guid> visibleRules = await targets.VisibleAsync(rules, visible, token);

        Dictionary<Guid, VirtualButton> buttons = await database.Set<VirtualButton>().AsNoTracking()
            .Where(button => points.Contains(button.Id)).ToDictionaryAsync(button => button.Id, token);
        Dictionary<Guid, string> groups = await database.Set<ControlGroup>().AsNoTracking()
            .Where(group => points.Contains(group.Id)).ToDictionaryAsync(group => group.Id, group => group.Name, token);

        Dictionary<Guid, ValueScale> scales = await GroupTargets.ScalesAsync(database, points, token);

        return items.Select(item =>
        {
            bool rule = item.TargetKind == "rule";
            var card = rule ? null : cards.GetValueOrDefault(item.PointId);
            VirtualButton? button = item.TargetKind == VirtualTargets.ButtonKind ? buttons.GetValueOrDefault(item.PointId) : null;
            string? subsystem = button?.SubsystemId ?? card?.SubsystemId;
            // 不屬於任何子系統（或已刪除）的對象只有不受限的帳號看得到
            bool allowed = visible is null || (rule ? visibleRules.Contains(item.PointId)
                : subsystem is not null && visible.Contains(subsystem));
            if (!allowed || (named is not null && rule))
            {
                return null;
            }

            string source = item.Source switch { "Schedule" => "schedule", "Interlock" => "rule", "LoadShedding" => "loadShedding", _ => "manual" };
            string pointName = pointNames.GetValueOrDefault(item.PointId) ?? Deleted(item.PointId);
            string target = rule ? item.SourceName ?? Deleted(item.PointId)
                : item.TargetKind == VirtualTargets.ButtonKind ? $"虛擬按鍵－{button?.Name ?? Deleted(item.PointId)}"
                : item.TargetKind == VirtualTargets.GroupKind
                    ? $"群組－{groups.GetValueOrDefault(item.PointId) ?? Deleted(item.PointId)}"
                : card is null ? pointName : $"{card.Name}－{pointName}";
            string? text = item.TargetKind switch
            {
                "arming" => item.Value == 1 ? "警報開啟" : "警報關閉",
                "control" => GroupValues.ToText(item.Value, scales.GetValueOrDefault(item.PointId))
                    ?? states[item.PointId].FirstOrDefault(state => state.Code == item.Value)?.Text
                    ?? (item.Value == 1 ? card?.OnText : item.Value == 0 ? card?.OffText : null) switch
                    {
                        { Length: > 0 } label => label,
                        _ => null
                    },
                VirtualTargets.ButtonKind => button?.Kind == VirtualButtonKinds.Switch ? item.Value == 1 ? "開" : "關" : "按下",
                VirtualTargets.GroupKind => "套用",
                _ => null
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
                rule || item.TargetKind == EquipmentControlService.ReleaseKind ? null : item.Value, text, result, item.Reason, named is null ? item.Detail : null,
                source == "schedule" && notExecuted ? item.AcceptedAt : null, subsystem, card?.EquipmentId);
        }).OfType<OperationRecord>();
    }

    private async Task<IEnumerable<OperationRecord>> EventRecordsAsync(List<AuditEvent> items, string[]? visible,
        CancellationToken token)
    {
        Guid[] ids = [.. items.Select(item => Guid.TryParse(item.Target, out Guid id) ? id : Guid.Empty).Distinct()];
        List<EquipmentInterlockRule> rules = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .Where(rule => ids.Contains(rule.Id)).ToListAsync(token);
        HashSet<Guid> visibleRules = await targets.VisibleAsync(rules, visible, token);
        Dictionary<Guid, (string Name, Guid[] Points)> schedules = (await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)).ToListAsync(token)).ToDictionary(item => item.Id, item =>
            {
                ScheduleService.Definition definition = ScheduleService.Read(item.Published ?? item.Draft, configuration)!;
                return (ScheduleService.DisplayName(item.Id, definition),
                    definition.Targets.Select(target => target.PointId).ToArray());
            });
        Guid[] schedulePoints = [.. schedules.Values.SelectMany(item => item.Points).Distinct()];
        Dictionary<Guid, string> subsystems = await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where schedulePoints.Contains(card.PointId)
            select new { card.PointId, equipment.SubsystemId }).ToDictionaryAsync(row => row.PointId, row => row.SubsystemId, token);
        var alarms = await database.Set<AlarmEvent>().AsNoTracking().Where(item => ids.Contains(item.Id))
            .Select(item => new { item.Id, item.AlarmText, item.SubsystemId }).ToDictionaryAsync(item => item.Id, token);

        return items.Select(item =>
        {
            Guid id = Guid.TryParse(item.Target, out Guid parsed) ? parsed : Guid.Empty;
            string target;
            string? subsystem = null;
            bool allowed;
            if (item.Operation is "control.interlock-pause-all" or "control.interlock-resume-all")
            {
                (target, allowed) = ("連動總開關", true);
            }
            else if (item.Operation == "alarm.acknowledge")
            {
                var alarm = alarms.GetValueOrDefault(id);
                subsystem = alarm?.SubsystemId;
                target = alarm?.AlarmText ?? "警報 " + Short(id);
                allowed = visible is null || (subsystem is not null && visible.Contains(subsystem));
            }
            else if (item.Operation.StartsWith("schedule.", StringComparison.Ordinal))
            {
                bool exists = schedules.TryGetValue(id, out (string Name, Guid[] Points) schedule);
                target = exists ? $"排程「{schedule.Name}」" : RemovedTarget("排程", id, item.TargetName);
                allowed = visible is null || (exists && schedule.Points.All(point =>
                    subsystems.TryGetValue(point, out string? owner) && visible.Contains(owner)));
            }
            else
            {
                EquipmentInterlockRule? rule = rules.FirstOrDefault(candidate => candidate.Id == id);
                target = rule is null ? RemovedTarget("連動", id, item.TargetName) : $"連動「{rule.Name}」";
                allowed = visible is null || visibleRules.Contains(id);
            }

            return allowed
                ? new OperationRecord(item.Id, item.OccurredAt, "manual", item.Actor, target, item.Operation, null, null,
                    item.StatusCode is >= 200 and < 300 ? "success" : "failed", null, item.Summary, null, subsystem, null)
                : null;
        }).OfType<OperationRecord>();
    }

    private static string Short(Guid id) => id.ToString()[..8];
    private static string Deleted(Guid id) => AuditTargetNames.Deleted(id);
    private static string RemovedTarget(string kind, Guid id, string? savedName) =>
        savedName is null ? $"{kind} {Deleted(id)}" : $"{kind}「{AuditTargetNames.Deleted(id, savedName)}」";
}
