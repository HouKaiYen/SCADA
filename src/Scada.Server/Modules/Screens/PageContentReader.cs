using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 一個子系統頁面上出現的內容。Equipment 為完整顯示的設備；Points 為各設備出現在此頁的點位，
/// 只放單一點位的設備僅含該點位與其回饋點位。Placed 為另外放到此平面圖頁的設備與點位。
/// </summary>
internal sealed record PageContent(IReadOnlySet<Guid> Equipment, IReadOnlyDictionary<Guid, Guid[]> Points,
    Guid[] PlacedEquipment, Guid[] PlacedPoints)
{
    public Guid[] PointIds() => [.. Points.Values.SelectMany(points => points)];
}

/// <summary>算出頁面內容：所在頁面的設備、另外放置的設備與點位，以及點位總表的格子。快照與即時推送共用。</summary>
internal sealed class PageContentReader(ScadaDbContext database)
{
    /// <summary><paramref name="only"/> 有值時（訪客）只含這些子系統的設備與點位。</summary>
    public async Task<PageContent> ReadAsync(string subsystemId, Guid pageId, string[]? only, CancellationToken token)
    {
        IQueryable<EquipmentItem> visible = database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => only == null || only.Contains(item.SubsystemId));
        Guid[] placedEquipment = await database.Set<EquipmentPlacement>().AsNoTracking()
            .Where(entry => entry.SubsystemId == subsystemId && entry.PageId == pageId)
            .Join(visible, entry => entry.EquipmentId, item => item.Id, (entry, _) => entry.EquipmentId)
            .Order().ToArrayAsync(token);
        Guid[] placedPoints = await database.Set<PointPlacement>().AsNoTracking()
            .Where(entry => entry.SubsystemId == subsystemId && entry.PageId == pageId)
            .Join(database.Set<EquipmentPoint>(), entry => entry.PointId, point => point.PointId, (_, point) => point)
            .Join(visible, point => point.EquipmentId, item => item.Id, (point, _) => point.PointId)
            .Order().ToArrayAsync(token);
        ILookup<string?, Guid> board = await BoardItemsAsync(subsystemId, pageId, token);
        Guid[] whole = [.. placedEquipment, .. board[PointBoardLayout.Equipment]];
        Guid[] groups = [.. board[PointBoardLayout.Group]];
        // 警報群組的格子帶出成員點位；已解散的群組沒有成員
        Guid[] members = await database.Set<AlarmGroupMember>().AsNoTracking()
            .Where(member => groups.Contains(member.RuleId)).Select(member => member.PointId).ToArrayAsync(token);
        Guid[] single = [.. placedPoints, .. board[PointBoardLayout.Point], .. members];

        HashSet<Guid> equipment = [.. await visible
            .Where(item => (item.SubsystemId == subsystemId && item.PageId == pageId) || whole.Contains(item.Id))
            .Select(item => item.Id).ToListAsync(token)];
        var points = await (
            from point in database.Set<EquipmentPoint>().AsNoTracking()
            join item in visible on point.EquipmentId equals item.Id
            where equipment.Contains(point.EquipmentId) || single.Contains(point.PointId)
                || database.Set<EquipmentPoint>().Any(shown => shown.FeedbackPointId == point.PointId && single.Contains(shown.PointId))
            select new { point.PointId, point.EquipmentId }).ToListAsync(token);
        return new PageContent(equipment,
            points.GroupBy(point => point.EquipmentId, point => point.PointId).ToDictionary(group => group.Key, group => group.ToArray()),
            placedEquipment, placedPoints);
    }

    private async Task<ILookup<string?, Guid>> BoardItemsAsync(string subsystemId, Guid pageId, CancellationToken token)
    {
        string? layout = await database.Set<GraphicPage>().AsNoTracking()
            .Where(page => page.SubsystemId == subsystemId && page.PageId == pageId)
            .Select(page => page.Layout).SingleOrDefaultAsync(token);
        return PointBoardLayout.Read(layout).SelectMany(section => section.Items!)
            // 群組格子的識別碼不保證是 Guid（解散後保留原值），解析不了的不會對到任何成員
            .ToLookup(item => item!.Kind, item => Guid.TryParse(item!.Id, out Guid id) ? id : Guid.Empty);
    }
}
