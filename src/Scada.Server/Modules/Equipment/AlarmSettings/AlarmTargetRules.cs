using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Modules.Equipment.AlarmSettings;

/// <summary>跳轉目標只能是設備目前出現的頁面：所在頁面、另外放置的平面圖頁，或放了設備（或其點位）的點位總表。</summary>
internal static class AlarmTargetRules
{
    public const string Message = "警報只能跳到設備出現的頁面或警報位置畫面";

    public static async Task<bool> AllowsAsync(ScadaDbContext database, EquipmentItem item, Guid[] pointIds,
        AlarmTarget target, CancellationToken token)
    {
        if (target.Kind == AlarmTarget.Locate)
        {
            return target.SubsystemId is null && target.PageId is null;
        }
        if (target.Kind != AlarmTarget.Page || target.SubsystemId is not string subsystem)
        {
            return false;
        }
        if (subsystem == item.SubsystemId && target.PageId == item.PageId)
        {
            return true;
        }
        if (target.PageId is not Guid page)
        {
            return false;
        }
        if (await database.Set<EquipmentPlacement>().AnyAsync(placement => placement.EquipmentId == item.Id
                && placement.SubsystemId == subsystem && placement.PageId == page, token)
            || await database.Set<PointPlacement>().AnyAsync(placement => pointIds.Contains(placement.PointId)
                && placement.SubsystemId == subsystem && placement.PageId == page, token))
        {
            return true;
        }

        string? layout = await database.Set<GraphicPage>().AsNoTracking()
            .Where(graphic => graphic.SubsystemId == subsystem && graphic.PageId == page)
            .Select(graphic => graphic.Layout).SingleOrDefaultAsync(token);
        HashSet<string> wanted = [item.Id.ToString(), .. pointIds.Select(id => id.ToString())];
        return PointBoardLayout.Read(layout).SelectMany(section => section.Items ?? [])
            .Any(entry => entry is not null && entry.Kind != PointBoardLayout.Group && wanted.Contains(entry.Id!));
    }
}
