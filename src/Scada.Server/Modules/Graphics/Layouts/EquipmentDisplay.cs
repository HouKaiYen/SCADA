using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Graphics.Layouts;

/// <summary>設備在圖控中的兩個獨立顯示選項。</summary>
internal sealed record EquipmentDisplay(Guid EquipmentId,
    [property: JsonRequired] bool ShowMarkerName, [property: JsonRequired] bool ShowBesidePlan)
{
    public static Task<EquipmentDisplay[]> ReadAsync(ScadaDbContext database, string subsystemId,
        string[]? visible, CancellationToken token)
    {
        IQueryable<GraphicEquipmentMarker> equipment = database.Set<GraphicEquipmentMarker>()
            .Where(marker => marker.SubsystemId == subsystemId);
        IQueryable<Guid> points =
            from marker in database.Set<GraphicPointMarker>()
            join point in database.Set<EquipmentPoint>() on marker.PointId equals point.PointId
            where marker.SubsystemId == subsystemId
            select point.EquipmentId;
        IQueryable<EquipmentItem> items = database.Set<EquipmentItem>().AsNoTracking();
        if (visible is not null)
        {
            items = items.Where(item => visible.Contains(item.SubsystemId));
        }
        return items.Where(item => item.SubsystemId == subsystemId ||
                equipment.Any(marker => marker.EquipmentId == item.Id) || points.Contains(item.Id))
            .OrderBy(item => item.Id)
            .Select(item => new EquipmentDisplay(item.Id, item.ShowMarkerName, item.ShowBesidePlan))
            .ToArrayAsync(token);
    }

    /// <summary>只改此次指定的設備。舊版畫面未送清單且明確切換整體設定時，才套用到全部設備。</summary>
    public static async Task<bool> ApplyAsync(ScadaDbContext database, string subsystemId,
        EquipmentDisplay[]? changes, bool? legacy, CancellationToken token)
    {
        if (changes is null && legacy is null)
        {
            return true;
        }

        IQueryable<EquipmentItem> query = database.Set<EquipmentItem>().Where(item => item.SubsystemId == subsystemId);
        Dictionary<Guid, EquipmentDisplay> wanted = [];
        if (changes is not null)
        {
            foreach (EquipmentDisplay change in changes)
            {
                if (change is null || !wanted.TryAdd(change.EquipmentId, change))
                {
                    return false;
                }
            }
            Guid[] ids = [.. wanted.Keys];
            query = query.Where(item => ids.Contains(item.Id));
        }

        EquipmentItem[] items = await query.ToArrayAsync(token);
        if (changes is not null && items.Length != changes.Length)
        {
            return false;
        }
        foreach (EquipmentItem item in items)
        {
            EquipmentDisplay? change = wanted.GetValueOrDefault(item.Id);
            bool showName = change?.ShowMarkerName ?? legacy!.Value;
            bool beside = change?.ShowBesidePlan ?? item.ShowBesidePlan;
            if (item.ShowMarkerName == showName && item.ShowBesidePlan == beside)
            {
                continue;
            }
            item.ShowMarkerName = showName;
            item.ShowBesidePlan = beside;
            item.Revision++;
        }
        return true;
    }
}
