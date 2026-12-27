using Scada.Server.Modules.Alarms.Detection;

namespace Scada.Server.Modules.Acquisition;

/// <summary>
/// 供警報與連動省略不必要的判斷：設備讀取很快，讀值更新時使用的點位多半沒有變化。
/// 判斷過後點位的讀值沒變、採集也還沒再檢查設定時，不需要查詢資料庫；最多省略 longest 這麼久。
/// </summary>
internal sealed class ReadingWatch(CurrentReadings readings, TimeProvider clock, TimeSpan longest)
{
    private SamplingRound? round;
    private DateTimeOffset judgedAt;
    private IReadOnlyDictionary<Guid, PointSample> judged = new Dictionary<Guid, PointSample>();

    public bool IsUnchanged(SamplingRound? now, IReadOnlyCollection<Guid> pointIds)
    {
        if (now is null || round is null || now.StartedAt != round.StartedAt || clock.GetUtcNow() - judgedAt >= longest)
        {
            return false;
        }

        IReadOnlyDictionary<Guid, PointSample> latest = readings.Of(pointIds);
        return latest.Count == judged.Count
            && latest.All(item => judged.TryGetValue(item.Key, out PointSample? before) && ReferenceEquals(before, item.Value));
    }

    /// <summary>必須在取得判斷用的讀值之前呼叫：判斷期間的變化下次仍會發現。</summary>
    public void Judged(SamplingRound? now, IReadOnlyCollection<Guid> pointIds)
    {
        round = now;
        judgedAt = clock.GetUtcNow();
        judged = readings.Of(pointIds);
    }

    public void Reset() => round = null;
}
