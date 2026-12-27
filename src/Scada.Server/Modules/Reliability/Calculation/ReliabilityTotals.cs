using Scada.Server.Modules.Points;
using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Reliability.Calculation;

/// <summary>某一版設定在一段時間內的累計，不含逐段明細。</summary>
internal sealed record ReliabilityTotal(TimeSpan Operating, TimeSpan Overload, TimeSpan Offline)
{
    public static readonly ReliabilityTotal Zero = new(TimeSpan.Zero, TimeSpan.Zero, TimeSpan.Zero);

    public bool HasAccumulatedTime => Operating != TimeSpan.Zero || Overload != TimeSpan.Zero;

    public double Percent => HasAccumulatedTime
        ? Operating.TotalSeconds / (Operating + Overload).TotalSeconds * 100 : 100;

    public ReliabilityTotal Add(ReliabilityTotal other) =>
        new(Operating + other.Operating, Overload + other.Overload, Offline + other.Offline);
}

/// <summary>
/// 從生效起累計各版設定的時數。已算過的時段記在記憶體，之後只讀新增的讀值；
/// 伺服器重新啟動後第一次查詢會重新累計。
/// </summary>
internal sealed class ReliabilityTotals(IMemoryCache cache)
{
    /// <summary>最近這段時間的讀值可能還在寫入，每次重新計算。</summary>
    private static readonly TimeSpan Unsettled = TimeSpan.FromHours(1);

    /// <summary>每次讀取的最長時段，避免一次把多年的讀值放進記憶體。</summary>
    private static readonly TimeSpan Segment = TimeSpan.FromDays(30);

    /// <summary>讀取兩個判斷點位在 [from, to) 的讀值，依時間排序。</summary>
    public delegate Task<IReadOnlyList<PointSample>> LoadSamples(
        ReliabilityBinding binding, DateTime from, DateTime to, CancellationToken cancellationToken);

    /// <summary>設定內容不同就是不同的鍵，修改設定後不會沿用舊的累計。</summary>
    private sealed record Key(ReliabilityBinding Binding, DateTime From);

    private sealed record Checkpoint(DateTime Through, ReliabilityTotal Total);

    public async Task<ReliabilityTotal> AccumulateAsync(ReliabilityBinding binding, DateTime from, DateTime to,
        DateTime now, LoadSamples load, ReliabilityCarryover? carryover = null, CancellationToken cancellationToken = default)
    {
        Key key = new(binding, from);
        // 較早的讀值可能已刪除，由保存的累計接續
        Checkpoint start = carryover is { } kept && from == binding.EffectiveAt && kept.Through <= to
            ? new Checkpoint(kept.Through, new(kept.Operating, kept.Overload, kept.Offline))
            : new Checkpoint(from, ReliabilityTotal.Zero);
        Checkpoint checkpoint = cache.Get<Checkpoint>(key) ?? start;
        if (checkpoint.Through > to)
        {
            checkpoint = start;
        }

        DateTime settled = now - Unsettled < to ? now - Unsettled : to;
        while (checkpoint.Through < settled)
        {
            DateTime next = settled - checkpoint.Through > Segment ? checkpoint.Through + Segment : settled;
            ReliabilityReport segment = await CalculateAsync(binding, checkpoint.Through, next, load, cancellationToken);
            checkpoint = new Checkpoint(next, checkpoint.Total.Add(segment.Total));
            cache.Set(key, checkpoint, new MemoryCacheEntryOptions { SlidingExpiration = TimeSpan.FromDays(1) });
        }

        return checkpoint.Through < to
            ? checkpoint.Total.Add((await CalculateAsync(binding, checkpoint.Through, to, load, cancellationToken)).Total)
            : checkpoint.Total;
    }

    /// <summary>直接計算一段時間，不使用已記住的累計。</summary>
    public static async Task<ReliabilityReport> CalculateAsync(ReliabilityBinding binding, DateTime from, DateTime to,
        LoadSamples load, CancellationToken cancellationToken)
    {
        // 往前多讀一個有效期限，取得開始時仍有效的讀值
        DateTime lookback = from - TimeSpan.FromTicks(Math.Min(from.Ticks,
            TimeSpan.FromSeconds(binding.ValidForSeconds).Ticks));
        IReadOnlyList<PointSample> samples = await load(binding, lookback, to, cancellationToken);
        return ReliabilityCalculation.Calculate(binding, from, to,
            [.. samples.Where(sample => sample.PointId == binding.OperatingPointId)],
            [.. samples.Where(sample => sample.PointId == binding.FaultPointId)]);
    }
}
