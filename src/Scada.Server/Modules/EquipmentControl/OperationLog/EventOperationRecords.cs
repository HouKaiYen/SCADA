using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>把受稽核的操作組成操作紀錄的文字；看不到的對象不列出。</summary>
internal static class EventOperationRecords
{
    public static async Task<IEnumerable<OperationRecord>> ReadAsync(ScadaDbContext database, InterlockTargets targets,
        IConfiguration configuration, List<AuditEvent> items, string[]? visible, CancellationToken token)
    {
        Guid[] ids = [.. items.Select(item => Guid.TryParse(item.Target, out Guid id) ? id : Guid.Empty).Distinct()];
        List<EquipmentInterlockRule> rules = await database.Set<EquipmentInterlockRule>().AsNoTracking()
            .Where(rule => ids.Contains(rule.Id)).ToListAsync(token);
        HashSet<Guid> visibleRules = await targets.VisibleAsync(rules, visible, token);
        Dictionary<Guid, (string Name, Guid[] Points)> schedules = (await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)).ToListAsync(token)).ToDictionary(item => item.Id, item =>
            {
                ScheduleService.Definition definition = ScheduleDefinitions.Read(item.Published ?? item.Draft, configuration)!;
                return (ScheduleDefinitions.DisplayName(item.Id, definition),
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
            else if (item.Operation == "alarm.acknowledge-all")
            {
                // 沒有指定子系統時，範圍是操作人可查看的全部警報
                subsystem = item.Target;
                target = subsystem is null ? "全部警報" : SubsystemCatalog.NameOf(subsystem) + "警報";
                allowed = visible is null || subsystem is null || visible.Contains(subsystem);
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
