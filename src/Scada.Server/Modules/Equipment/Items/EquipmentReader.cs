using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>讀取設備清單與單一設備摘要，含點位數、平面圖位置與警報設定。</summary>
internal sealed class EquipmentReader(ScadaDbContext database, EquipmentPlacementService placements)
{
    /// <summary><paramref name="visible"/> 有值時只回這些子系統的設備；null 代表不受限。</summary>
    public async Task<OperationResult> ListAsync(string? subsystem, Guid? page, string[]? visible, CancellationToken token)
    {
        IQueryable<EquipmentItem> query = database.Set<EquipmentItem>().AsNoTracking();
        if (visible is not null)
        {
            query = query.Where(item => visible.Contains(item.SubsystemId));
        }
        if (subsystem is not null)
        {
            query = query.Where(item => item.SubsystemId == subsystem);
        }
        if (page is Guid pageId)
        {
            query = query.Where(item => item.PageId == pageId);
        }

        List<EquipmentService.Summary> items = await Summaries(query.OrderBy(item => item.Name)).ToListAsync(token);
        return OperationResult.Completed(await WithPlacementsAsync(items, token));
    }

    public async Task<EquipmentService.Summary> SummaryAsync(Guid id, CancellationToken token) =>
        (await WithPlacementsAsync([await Summaries(database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => item.Id == id)).SingleAsync(token)], token))[0];

    private async Task<List<EquipmentService.Summary>> WithPlacementsAsync(List<EquipmentService.Summary> items, CancellationToken token)
    {
        Guid[] ids = [.. items.Select(item => item.Id)];
        ILookup<Guid, PagePlacement> placed = await placements.OfEquipmentAsync(ids, token);
        Dictionary<Guid, AlarmTarget?> targets = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)).ToDictionaryAsync(item => item.Id, item => item.AlarmTarget, token);
        Dictionary<Guid, AlarmCameras> cameras = await AlarmCameraStore.ReadAsync(database, ids, token);
        return [.. items.Select(item => item with
        {
            Placements = [.. placed[item.Id]],
            AlarmTarget = targets[item.Id],
            AlarmCameras = cameras.GetValueOrDefault(item.Id)
        })];
    }

    private IQueryable<EquipmentService.Summary> Summaries(IQueryable<EquipmentItem> query)
    {
        IQueryable<EquipmentPoint> equipmentPoints = database.Set<EquipmentPoint>();
        return query.Select(item => new EquipmentService.Summary(item.Id, item.Name, item.SubsystemId, item.PageId, item.Icon,
            item.ShowBesidePlan, item.Revision,
            equipmentPoints.Count(point => point.EquipmentId == item.Id)));
    }
}
