using Scada.Server.Modules.Equipment.AlarmSettings;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms;

/// <summary>
/// 警報要切到的監控畫面，推送與清單共用。單點警報依序取點位的設定、設備的設定、設備的所在頁面；
/// 設定的頁面不再出現該設備時視為未設定。群組警報取放置它的第一張點位總表。沒有目標時為 null。
/// </summary>
internal static class AlarmDestinations
{
    /// <summary>判斷目標所需的事件快照。</summary>
    internal sealed record Source(Guid EventId, Guid? RuleId, string SubsystemId, Guid? EquipmentId, Guid? PageId, Guid? PointId);

    public static async Task<IReadOnlyDictionary<Guid, string?>> ResolveAsync(ScadaDbContext database,
        IReadOnlyCollection<Source> sources, CancellationToken cancellationToken)
    {
        IReadOnlyDictionary<Guid, string?> groups = await GroupsAsync(database, sources, cancellationToken);
        Dictionary<(Guid, Guid?), string?> custom = await CustomAsync(database, sources, cancellationToken);
        return sources.ToDictionary(source => source.EventId, source =>
            source.RuleId is Guid rule && groups.TryGetValue(rule, out string? board) ? board
            : (source.EquipmentId is Guid equipment ? custom.GetValueOrDefault((equipment, source.PointId)) : null)
                ?? Home(source.SubsystemId, source.EquipmentId, source.PageId));
    }

    /// <summary>未另外設定時的目標：設備所在頁面；沒有頁面的子系統開啟子系統畫面；沒有設備時不切換。</summary>
    internal static string? Home(string subsystemId, Guid? equipmentId, Guid? pageId) =>
        equipmentId is null ? null : Page(subsystemId, pageId);

    private static string Page(string subsystemId, Guid? pageId) =>
        $"/monitoring/subsystems/{subsystemId}" + (pageId is Guid page ? $"?page={page:D}" : "");

    private static string Locate(Guid equipmentId, Guid? pointId) =>
        "/monitoring/alarm-location?" + (pointId is Guid point ? $"point={point:D}&" : "") + $"equipment={equipmentId:D}";

    /// <summary>各群組的目標；沒有放上任何總表者為 null，不是群組的規則不在結果中。</summary>
    private static async Task<IReadOnlyDictionary<Guid, string?>> GroupsAsync(ScadaDbContext database,
        IReadOnlyCollection<Source> sources, CancellationToken cancellationToken)
    {
        Guid[] rules = [.. sources.Select(source => source.RuleId).OfType<Guid>().Distinct()];
        Guid[] groups = await database.Set<AlarmGroup>().AsNoTracking()
            .Where(group => rules.Contains(group.RuleId)).Select(group => group.RuleId).ToArrayAsync(cancellationToken);
        Dictionary<Guid, string?> targets = groups.ToDictionary(id => id, _ => (string?)null);
        if (groups.Length == 0)
        {
            return targets;
        }

        var boards = await (
            from graphic in database.Set<GraphicPage>().AsNoTracking()
            join page in database.Set<SitePage>() on graphic.PageId equals page.Id
            join subsystem in database.Set<SiteSubsystem>() on graphic.SubsystemId equals subsystem.Id
            where page.Kind == SitePage.Board && subsystem.Enabled
            orderby subsystem.SortOrder, subsystem.Id, page.SortOrder, page.Id
            select new { graphic.SubsystemId, graphic.PageId, graphic.Layout }).ToListAsync(cancellationToken);
        foreach (var board in boards)
        {
            foreach (string? id in PointBoardLayout.Read(board.Layout).SelectMany(section => section.Items ?? [])
                .Where(item => item?.Kind == PointBoardLayout.Group).Select(item => item!.Id))
            {
                if (Guid.TryParse(id, out Guid group) && targets.TryGetValue(group, out string? found) && found is null)
                {
                    targets[group] = Page(board.SubsystemId, board.PageId);
                }
            }
        }
        return targets;
    }

    /// <summary>點位或設備另外設定、目前仍有效的目標，以設備與觸發點位為鍵；沒有設定者不在結果中。</summary>
    private static async Task<Dictionary<(Guid, Guid?), string?>> CustomAsync(ScadaDbContext database,
        IReadOnlyCollection<Source> sources, CancellationToken cancellationToken)
    {
        Guid[] ids = [.. sources.Select(source => source.EquipmentId).OfType<Guid>().Distinct()];
        Dictionary<Guid, EquipmentItem> equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)
                && (item.AlarmTargetKind != null || database.Set<EquipmentPoint>()
                    .Any(point => point.EquipmentId == item.Id && point.AlarmTargetKind != null)))
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        Dictionary<(Guid, Guid?), string?> targets = [];
        if (equipment.Count == 0)
        {
            return targets;
        }

        Guid[] customized = [.. equipment.Keys];
        ILookup<Guid, EquipmentPoint> points = (await database.Set<EquipmentPoint>().AsNoTracking()
                .Where(point => customized.Contains(point.EquipmentId)).ToListAsync(cancellationToken))
            .ToLookup(point => point.EquipmentId);
        PointBoardContents boards = new(database);
        Dictionary<(Guid, AlarmTarget), bool> allowed = [];
        foreach ((Guid equipmentId, Guid? pointId) in sources.Where(source => source.EquipmentId is Guid id && equipment.ContainsKey(id))
            .Select(source => (source.EquipmentId!.Value, source.PointId)).Distinct())
        {
            EquipmentItem item = equipment[equipmentId];
            AlarmTarget?[] candidates =
                [points[equipmentId].FirstOrDefault(point => point.PointId == pointId)?.AlarmTarget, item.AlarmTarget];
            foreach (AlarmTarget target in candidates.OfType<AlarmTarget>())
            {
                if (!allowed.TryGetValue((equipmentId, target), out bool valid))
                {
                    valid = await AlarmTargetCheck.AllowsAsync(database, boards, item,
                        [.. points[equipmentId].Select(point => point.PointId)], target, cancellationToken);
                    allowed[(equipmentId, target)] = valid;
                }
                if (valid)
                {
                    targets[(equipmentId, pointId)] = target.Kind == AlarmTarget.Locate
                        ? Locate(equipmentId, pointId) : Page(target.SubsystemId!, target.PageId);
                    break;
                }
            }
        }
        return targets;
    }
}
