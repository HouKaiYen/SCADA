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

        var rows = await (
            from occurrence in database.Set<AlarmEvent>().AsNoTracking()
            join rule in database.Set<AlarmRule>() on occurrence.RuleId equals rule.Id
            where ids.Contains(occurrence.Id)
            orderby occurrence.RaisedAt, occurrence.Id
            select new { Event = occurrence, rule.Name, rule.Category }).ToListAsync(cancellationToken);
        return [.. rows.Select(row =>
        {
            AlarmEvent item = row.Event;
            string subsystemId = item.SubsystemId ?? row.Category;
            return new AlarmPush(item.Id, change, item.Level, item.AlarmText ?? row.Name, subsystemId, item.PageId,
                item.PageName, item.EquipmentName, item.RaisedAt, Href(subsystemId, item.EquipmentId, item.PageId),
                item.AcknowledgedBy, item.AcknowledgedAt,
                item.AutomationRule);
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
