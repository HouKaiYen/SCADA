using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.PointTrends;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Modules.HistoryRetention;

/// <summary>刪除超過保存期限的歷史讀值與它的每小時統計。</summary>
internal sealed class ExpiredSamples(ScadaDbContext database, ReliabilityService reliability, TimeProvider clock)
{
    /// <summary>每批各自提交，避免長時間占用資料表影響採集。</summary>
    private const int BatchSize = 5000;

    /// <summary>先保存可靠度累計再分批刪除，中途停止時下次可以接續。</summary>
    public async Task<int> RemoveAsync(CancellationToken token)
    {
        HistoryRetentionSettings settings = await database.Set<HistoryRetentionSettings>().AsNoTracking()
            .SingleOrDefaultAsync(token) ?? new();
        DateTime now = clock.GetUtcNow().UtcDateTime;
        DateTime pointCutoff = now.AddYears(-settings.PointYears);
        DateTime energyCutoff = now.AddYears(-settings.EnergyYears);

        // 一律累計到較晚的界線，點位曾改接到另一類設備時也不會漏算
        await reliability.CarryForwardAsync(pointCutoff > energyCutoff ? pointCutoff : energyCutoff, token);

        HashSet<Guid> energyPoints = [.. await (
            from setting in database.Set<EquipmentPoint>()
            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id
            where equipment.SubsystemId == MeterCatalog.Subsystem
            select setting.PointId).ToListAsync(token)];
        int removed = 0;
        foreach (Guid point in await database.Set<Point>().Select(point => point.Id).ToListAsync(token))
        {
            DateTime cutoff = energyPoints.Contains(point) ? energyCutoff : pointCutoff;
            removed += await RemoveAsync(point, cutoff, token);
            await database.Set<PointHour>().Where(hour => hour.PointId == point && hour.HourAt < cutoff).ExecuteDeleteAsync(token);
            await database.Set<PointRecording>().Where(part => part.PointId == point && part.RecordedUntil < cutoff)
                .ExecuteDeleteAsync(token);
        }

        return removed;
    }

    /// <summary>讀值只在改變時寫入，因此保留期限前的最後一筆，期限起點的值與目前值才不會消失。</summary>
    private async Task<int> RemoveAsync(Guid point, DateTime cutoff, CancellationToken token)
    {
        DateTime? kept = await database.Set<PointSample>()
            .Where(sample => sample.PointId == point && sample.SampledAt < cutoff && !sample.CurrentOnly)
            .MaxAsync(sample => (DateTime?)sample.SampledAt, token);
        if (kept is not DateTime oldest)
        {
            return 0;
        }

        int removed = 0;
        int batch;
        do
        {
            batch = await database.Database.ExecuteSqlAsync($"""
                DELETE FROM scada_point_samples WHERE point_id = {point} AND sampled_at IN (
                    SELECT sampled_at FROM scada_point_samples WHERE point_id = {point} AND sampled_at < {oldest}
                    ORDER BY sampled_at LIMIT {BatchSize})
                """, token);
            removed += batch;
        }
        while (batch == BatchSize);
        return removed;
    }
}
