namespace Scada.Server.Modules.Acquisition;

/// <summary>
/// 全部點位目前的讀值。只有採集服務寫入，且在存檔成功後才更新；警報與連動由此取得讀值，不必每次查詢資料庫。
/// 一輪的變化一次生效，讀取者不會只看到其中一部分。
/// </summary>
internal sealed class CurrentReadings
{
    private readonly Lock gate = new();
    private Dictionary<Guid, PointSample> latest = [];

    public PointSample? Find(Guid pointId)
    {
        lock (gate)
        {
            return latest.GetValueOrDefault(pointId);
        }
    }

    /// <summary>指定點位的讀值；沒有讀值的點位不在結果中。</summary>
    public IReadOnlyDictionary<Guid, PointSample> Of(IReadOnlyCollection<Guid> pointIds)
    {
        Dictionary<Guid, PointSample> found = new(pointIds.Count);
        lock (gate)
        {
            foreach (Guid id in pointIds)
            {
                if (latest.TryGetValue(id, out PointSample? sample))
                {
                    found[id] = sample;
                }
            }
        }

        return found;
    }

    /// <summary>以資料庫的內容整批取代；沒有出現的點位視為沒有讀值。</summary>
    public void Replace(IEnumerable<PointSample> samples)
    {
        Dictionary<Guid, PointSample> next = samples.ToDictionary(sample => sample.PointId);
        lock (gate)
        {
            latest = next;
        }
    }

    /// <summary>更新一輪採集中有變化的點位。</summary>
    public void Apply(IReadOnlyCollection<PointSample> changed)
    {
        lock (gate)
        {
            foreach (PointSample sample in changed)
            {
                latest[sample.PointId] = sample;
            }
        }
    }
}
