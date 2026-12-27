using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Scada.Server.Modules.Acquisition.Sampling;
using Scada.Server.Modules.Energy.DemandShedding;
using System.Security.Claims;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 一個子系統的狀態彙總；有作用中警報（未恢復或未確認）或離線設備時為 abnormal。
/// 確認警報不代表條件已恢復，所以不讓狀態回到正常。
/// 有設備從未讀到為 unknown；沒有任何監看中的點位為 unmonitored，兩者都不能說是 normal。
/// </summary>
internal sealed record SubsystemSummary(string Id, int Unacknowledged, int ActiveAlarms, int OfflineEquipment,
    int UnreadEquipment, [property: JsonIgnore] bool Monitored)
{
    public string State => ActiveAlarms > 0 || OfflineEquipment > 0 ? "abnormal"
        : UnreadEquipment > 0 ? "unknown"
        : Monitored ? "normal" : "unmonitored";
}

/// <summary>需量卸載的目前需量（讀不到為 null）與卸載到的最高階段（0 代表沒有卸載）。</summary>
internal sealed record DemandSummary(double? DemandKw, int Stage);

/// <summary>
/// 監控總覽的彙總；快照 API 與 <c>OverviewChanged</c> 推送共用。
/// 沒有設定需量來源或帳號不能查看能源管理時 LoadShedding 為 null。
/// </summary>
internal sealed record Overview(IReadOnlyList<SubsystemSummary> Subsystems, DemandSummary? LoadShedding);

internal sealed class OverviewService(ScadaDbContext database, RoleAccess access, DemandMeter meter, CurrentReadings readings)
{
    internal const string Screen = "overview";
    private const string EnergySubsystem = "energy";

    /// <summary>
    /// 所有啟用子系統的彙總，給帳號看之前須經 <see cref="VisibleToAsync"/> 過濾。
    /// 設備任一啟用點位的最新讀值品質不正常即視為離線；從未讀到的另外計數，通訊停用的點位不算監看中。
    /// </summary>
    public async Task<Overview> SummarizeAsync(CancellationToken token)
    {
        string[] subsystems = await database.Set<SiteSubsystem>().AsNoTracking().Where(item => item.Enabled)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).Select(item => item.Id).ToArrayAsync(token);

        var alarms = await (
            from occurrence in database.Set<AlarmEvent>()
            where occurrence.RecoveredAt == null || occurrence.AcknowledgedAt == null
            group occurrence by occurrence.SubsystemId ?? occurrence.RuleCategory into grouped
            select new
            {
                grouped.Key,
                Active = grouped.Count(),
                Unacknowledged = grouped.Count(item => item.AcknowledgedAt == null)
            }).ToDictionaryAsync(row => row.Key, token);

        // 每台設備各有哪幾種最新品質（沒有讀值為 null）
        var points = await (
            from card in database.Set<EquipmentPoint>()
            join point in database.Set<Point>() on card.PointId equals point.Id
            join item in database.Set<EquipmentItem>() on card.EquipmentId equals item.Id
            where point.Enabled
            select new { item.SubsystemId, item.Id, PointId = point.Id }).ToListAsync(token);
        IReadOnlyDictionary<Guid, PointSample> latest = readings.Of([.. points.Select(point => point.PointId)]);
        var qualities = points.Select(point => new
        {
            point.SubsystemId,
            point.Id,
            latest.GetValueOrDefault(point.PointId)?.Quality
        }).Distinct().ToList();
        var monitored = qualities.Where(row => row.Quality != SamplingWorker.DisabledQuality).ToLookup(row => row.SubsystemId);

        return new Overview([.. subsystems.Select(id => new SubsystemSummary(id, alarms.GetValueOrDefault(id)?.Unacknowledged ?? 0,
            alarms.GetValueOrDefault(id)?.Active ?? 0,
            monitored[id].Where(row => row.Quality is not (null or "good")).Select(row => row.Id).Distinct().Count(),
            monitored[id].Count(row => row.Quality is null),
            monitored[id].Any()))], await DemandAsync(token));
    }

    private async Task<DemandSummary?> DemandAsync(CancellationToken token)
    {
        Guid? source = await database.Set<DemandSheddingSettings>().AsNoTracking()
            .Select(item => item.SourceEquipmentId ?? item.SourceVirtualMeterId).SingleOrDefaultAsync(token);
        if (source is null)
        {
            return null;
        }
        int stage = await database.Set<DemandSheddingActiveStage>().MaxAsync(item => (int?)item.Stage, token) ?? 0;
        // 卡片只顯示到小數一位，較小的跳動不必推送
        return new DemandSummary(await meter.ReadAsync(source, token) is { } kilowatts ? Math.Round(kilowatts, 1) : null, stage);
    }

    /// <summary>只留下帳號可查看的子系統；需量卸載另需能源管理查看權，訪客一律不給。</summary>
    public async Task<Overview> VisibleToAsync(ClaimsPrincipal principal, Overview overview, CancellationToken token)
    {
        string[]? visible = await access.VisibleSubsystemsAsync(principal, token);
        return visible is null ? overview : new Overview([.. overview.Subsystems.Where(item => visible.Contains(item.Id))],
            !VisitorPrincipal.Is(principal) && visible.Contains(EnergySubsystem) ? overview.LoadShedding : null);
    }
}
