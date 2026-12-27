using Scada.Server.Modules.Alarms.AlarmGroups;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.LiveAlarms;

/// <summary>由已儲存的事件快照組出即時推送內容。</summary>
internal static class AlarmPushes
{
    /// <summary>讀取事件目前保存的狀態，因此復歸事件也帶有先前的確認者與時間。</summary>
    public static async Task<AlarmPush[]> LoadAsync(ScadaDbContext database, IReadOnlyCollection<Guid> ids, string change,
        CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        List<AlarmEvent> rows = await database.Set<AlarmEvent>().AsNoTracking()
            .Where(occurrence => ids.Contains(occurrence.Id))
            .OrderBy(occurrence => occurrence.RaisedAt).ThenBy(occurrence => occurrence.Id)
            .ToListAsync(cancellationToken);
        Guid?[] ruleIds = [.. rows.Select(item => (Guid?)item.RuleId).Distinct()];
        ILookup<Guid, string> members = (await AlarmGroupScope.Members(database)
                .Where(member => ruleIds.Contains(member.RuleId)).Distinct().ToListAsync(cancellationToken))
            .ToLookup(member => member.RuleId, member => member.SubsystemId);
        IReadOnlyDictionary<Guid, string?> destinations = await AlarmDestinations.ResolveAsync(database,
            [.. rows.Select(item => new AlarmDestinations.Source(item.Id, item.RuleId, item.SubsystemId ?? item.RuleCategory,
                item.EquipmentId, item.PageId, item.PointId))], cancellationToken);
        return [.. rows.Select(item =>
        {
            string subsystemId = item.SubsystemId ?? item.RuleCategory;
            return new AlarmPush(item.Id, change, item.Level, item.AlarmText ?? item.RuleName, subsystemId, item.PageId,
                item.PageName, item.EquipmentName, item.RaisedAt, destinations[item.Id],
                item.AcknowledgedBy, item.AcknowledgedAt,
                item.AutomationRule)
            {
                MemberSubsystems = item.RuleId is Guid rule ? [.. members[rule]] : []
            };
        })];
    }
}
