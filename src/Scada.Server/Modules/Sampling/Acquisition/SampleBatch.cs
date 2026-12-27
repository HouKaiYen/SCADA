using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Sampling.Acquisition;

/// <summary>一次存入資料庫的讀值。</summary>
/// <param name="Added">新增的讀值。</param>
/// <param name="Superseded">已被取代、僅供目前值的紀錄，要刪除。</param>
/// <param name="Promoted">僅供目前值的紀錄，要改為歷史。</param>
internal sealed record SampleBatch(List<PointSample> Added, List<PointSample> Superseded, List<PointSample> Promoted)
{
    /// <summary>每個點位最新的一筆。</summary>
    public IReadOnlyList<PointSample> Newest() =>
        [.. Added.GroupBy(sample => sample.PointId).Select(point => point.Last())];

    /// <summary>
    /// 整批存入，並刪除或改寫被取代的紀錄。重複存入同一筆不會失敗；讀取之後已刪除的點位略過，不讓其他點位跟著存不進去。
    /// </summary>
    public async Task SaveAsync(ScadaDbContext database, CancellationToken cancellationToken)
    {
        Guid[] addedPoints = [.. Added.Select(sample => sample.PointId)];
        DateTime[] addedTimes = [.. Added.Select(sample => sample.SampledAt)];
        double?[] values = [.. Added.Select(sample => sample.Value)];
        string[] qualities = [.. Added.Select(sample => sample.Quality)];
        bool[] currentOnly = [.. Added.Select(sample => sample.CurrentOnly)];
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // 一次敘述寫入全部讀值；上萬個點位同時改變時，逐筆新增需要一秒以上
        await database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only)
            SELECT added.* FROM unnest({addedPoints}, {addedTimes}, {values}, {qualities}, {currentOnly})
                AS added(point_id, sampled_at, value, quality, current_only)
            JOIN scada_points AS point ON point.id = added.point_id
            ON CONFLICT DO NOTHING
            """, cancellationToken);
        if (Superseded.Count == 0 && Promoted.Count == 0)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        Guid[] points = [.. Superseded.Select(sample => sample.PointId)];
        DateTime[] times = [.. Superseded.Select(sample => sample.SampledAt)];
        await database.Database.ExecuteSqlAsync($"""
            DELETE FROM scada_point_samples AS sample USING unnest({points}, {times}) AS old(point_id, sampled_at)
            WHERE sample.point_id = old.point_id AND sample.sampled_at = old.sampled_at AND sample.current_only
            """, cancellationToken);
        Guid[] keptPoints = [.. Promoted.Select(sample => sample.PointId)];
        DateTime[] keptTimes = [.. Promoted.Select(sample => sample.SampledAt)];
        await database.Database.ExecuteSqlAsync($"""
            UPDATE scada_point_samples AS sample SET current_only = FALSE
            FROM unnest({keptPoints}, {keptTimes}) AS old(point_id, sampled_at)
            WHERE sample.point_id = old.point_id AND sample.sampled_at = old.sampled_at
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }
}
