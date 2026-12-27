using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition.History;

/// <summary>
/// 每個點位最新的一筆樣本，供其他查詢以 <c>SingleOrDefault(sample =&gt; sample.PointId == ...)</c> 取用整筆，或以 join 連接。
/// 不可在子查詢中只取單一欄位（Select(...).SingleOrDefault()）：每一列都會重算全部點位。
/// 逐點位由索引取一筆；直接對樣本表寫 OrderByDescending(...).FirstOrDefault() 的子查詢會掃過全部歷史，紀錄越多越慢。
/// </summary>
internal static class LatestSamples
{
    /// <summary>全部點位。</summary>
    public static IQueryable<PointSample> All(ScadaDbContext database) => database.Set<PointSample>().FromSql($"""
        SELECT latest.* FROM scada_points AS point CROSS JOIN LATERAL (
            SELECT * FROM scada_point_samples AS sample WHERE sample.point_id = point.id
            ORDER BY sample.sampled_at DESC LIMIT 1) AS latest
        """);

    /// <summary>只含指定的點位；畫面等只需少數點位時使用。</summary>
    public static IQueryable<PointSample> Of(ScadaDbContext database, Guid[] pointIds) => database.Set<PointSample>().FromSql($"""
        SELECT latest.* FROM scada_points AS point CROSS JOIN LATERAL (
            SELECT * FROM scada_point_samples AS sample WHERE sample.point_id = point.id
            ORDER BY sample.sampled_at DESC LIMIT 1) AS latest
        WHERE point.id = ANY({pointIds})
        """);

    /// <summary>全部點位最新的留存紀錄，不含只代表目前值的樣本。</summary>
    public static IQueryable<PointSample> Kept(ScadaDbContext database) => database.Set<PointSample>().FromSql($"""
        SELECT latest.* FROM scada_points AS point CROSS JOIN LATERAL (
            SELECT * FROM scada_point_samples AS sample WHERE sample.point_id = point.id AND NOT sample.current_only
            ORDER BY sample.sampled_at DESC LIMIT 1) AS latest
        """);
}
