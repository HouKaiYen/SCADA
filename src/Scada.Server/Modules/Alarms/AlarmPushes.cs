using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms;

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
        return [.. rows.Select(item =>
        {
            string subsystemId = item.SubsystemId ?? item.RuleCategory;
            return new AlarmPush(item.Id, change, item.Level, item.AlarmText ?? item.RuleName, subsystemId, item.PageId,
                item.PageName, item.EquipmentName, item.RaisedAt, Href(subsystemId, item.EquipmentId, item.PageId),
                item.AcknowledgedBy, item.AcknowledgedAt,
                item.AutomationRule)
            {
                MemberSubsystems = item.RuleId is Guid rule ? [.. members[rule]] : []
            };
        })];
    }

    /// <summary>
    /// add-alarm-jump-targets 的預設目標：設備所在頁面；沒有頁面的子系統開啟子系統畫面；沒有設備時不切換。
    /// 點位與設備的自訂目標、群組的點位總表尚未保存於後端。
    /// </summary>
    internal static string? Href(string subsystemId, Guid? equipmentId, Guid? pageId) =>
        equipmentId is null ? null
        : pageId is Guid page ? $"/monitoring/subsystems/{subsystemId}?page={page:D}"
        : $"/monitoring/subsystems/{subsystemId}";
}
