using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 一個子系統的狀態彙總；沒有作用中警報（未恢復或未確認）也沒有離線設備時為 normal，否則為 abnormal。
/// 確認警報不代表條件已恢復，所以不讓狀態回到正常。
/// </summary>
internal sealed record SubsystemSummary(string Id, int Unacknowledged, int ActiveAlarms, int OfflineEquipment)
{
    public string State => ActiveAlarms == 0 && OfflineEquipment == 0 ? "normal" : "abnormal";
}

/// <summary>監控總覽的彙總；快照 API 與 <c>OverviewChanged</c> 推送共用。</summary>
internal sealed record Overview(IReadOnlyList<SubsystemSummary> Subsystems)
{
    /// <summary>需量卸載的目前需量與階段；後端尚無即時需量來源，固定為 null。</summary>
    public object? LoadShedding { get; }
}

internal sealed class OverviewService(ScadaDbContext database, RoleAccess access)
{
    internal const string Screen = "overview";

    /// <summary>
    /// 所有啟用子系統的彙總，給帳號看之前須經 <see cref="VisibleToAsync"/> 過濾。
    /// 設備任一啟用點位的最新讀值品質不正常即視為離線；停用與尚未讀到的點位不計。
    /// </summary>
    public async Task<Overview> SummarizeAsync(CancellationToken token)
    {
        string[] subsystems = await database.Set<SiteSubsystem>().AsNoTracking().Where(item => item.Enabled)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).Select(item => item.Id).ToArrayAsync(token);

        var alarms = await (
            from occurrence in database.Set<AlarmEvent>()
            join rule in database.Set<AlarmRule>() on occurrence.RuleId equals rule.Id
            where occurrence.RecoveredAt == null || occurrence.AcknowledgedAt == null
            group occurrence by occurrence.SubsystemId ?? rule.Category into grouped
            select new
            {
                grouped.Key,
                Active = grouped.Count(),
                Unacknowledged = grouped.Count(item => item.AcknowledgedAt == null)
            }).ToDictionaryAsync(row => row.Key, token);

        DbSet<PointSample> samples = database.Set<PointSample>();
        IQueryable<Guid> lost = database.Set<Point>().Where(point => point.Enabled
                && samples.Where(sample => sample.PointId == point.Id).OrderByDescending(sample => sample.SampledAt).Take(1)
                    .Any(sample => sample.Quality != "good" && sample.Quality != SamplingWorker.DisabledQuality))
            .Select(point => point.Id);
        IQueryable<Guid> offlineItems = database.Set<EquipmentPoint>().Where(card => lost.Contains(card.PointId))
            .Select(card => card.EquipmentId);
        Dictionary<string, int> offline = await database.Set<EquipmentItem>().Where(item => offlineItems.Contains(item.Id))
            .GroupBy(item => item.SubsystemId).Select(grouped => new { grouped.Key, Count = grouped.Count() })
            .ToDictionaryAsync(row => row.Key, row => row.Count, token);

        return new Overview([.. subsystems.Select(id => new SubsystemSummary(id, alarms.GetValueOrDefault(id)?.Unacknowledged ?? 0,
            alarms.GetValueOrDefault(id)?.Active ?? 0, offline.GetValueOrDefault(id)))]);
    }

    /// <summary>只留下帳號可查看的子系統。</summary>
    public async Task<Overview> VisibleToAsync(ClaimsPrincipal principal, Overview overview, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(principal, token);
        return visible is null ? overview : new Overview([.. overview.Subsystems.Where(item => visible.Contains(item.Id))]);
    }
}
