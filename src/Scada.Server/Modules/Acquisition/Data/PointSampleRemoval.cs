using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

/// <summary>刪除點位前清除它的取樣歷史；須在刪除點位的同一個交易中呼叫。</summary>
internal static class PointSampleRemoval
{
    /// <summary>
    /// 先鎖住點位，等正在儲存的讀值完成，之後的讀值也寫不進來；否則清除歷史與刪除點位之間存入的讀值會讓刪除失敗。
    /// </summary>
    public static async Task RemoveSamplesAsync(this ScadaDbContext database, Guid[] pointIds, CancellationToken token)
    {
        await database.Set<Point>()
            .FromSql($"SELECT * FROM scada_points WHERE id = ANY({pointIds}) ORDER BY id FOR UPDATE")
            .AsNoTracking().Select(point => point.Id).ToListAsync(token);
        await database.Set<PointSample>().Where(sample => pointIds.Contains(sample.PointId)).ExecuteDeleteAsync(token);
    }
}
