using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Status;

/// <summary>通訊設備（Modbus 模組、BACnet 設備）的位址總數、使用數，與由使用中位址最近一筆樣本彙總的通訊狀態。</summary>
internal sealed record DeviceLink(int Total, int Used, string Status)
{
    public static readonly DeviceLink None = new(0, 0, "noData");

    /// <summary>沒有任何位址的設備不在結果中，以 <see cref="None"/> 表示。</summary>
    public static async Task<IReadOnlyDictionary<Guid, DeviceLink>> ReadAsync(
        ScadaDbContext database, Guid[] deviceIds, CancellationToken token)
    {
        var points = await database.Set<Point>().AsNoTracking()
            .Where(point => !point.IsCalculated && deviceIds.Contains(point.DeviceId))
            .Select(point => new { point.Id, point.DeviceId, point.Enabled }).ToListAsync(token);
        Guid[] enabledIds = [.. points.Where(point => point.Enabled).Select(point => point.Id)];
        Dictionary<Guid, string> quality = (await database.Set<PointSample>().FromSql(
                $"SELECT DISTINCT ON (point_id) point_id, sampled_at, value, quality, current_only FROM scada_point_samples WHERE point_id = ANY({enabledIds}) ORDER BY point_id, sampled_at DESC")
            .AsNoTracking().ToListAsync(token)).ToDictionary(sample => sample.PointId, sample => sample.Quality);
        return points.GroupBy(point => point.DeviceId).ToDictionary(group => group.Key, group =>
        {
            string[] states = [.. group.Where(point => point.Enabled).Select(point => quality.GetValueOrDefault(point.Id)).OfType<string>()];
            return new DeviceLink(group.Count(), group.Count(point => point.Enabled),
                Aggregate(states.Count(state => state == "good"), states.Count(state => state == "communicationLost")));
        });
    }

    private static string Aggregate(int good, int lost) =>
        good == 0 && lost == 0 ? "noData" : lost == 0 ? "online" : good == 0 ? "offline" : "partial";
}
