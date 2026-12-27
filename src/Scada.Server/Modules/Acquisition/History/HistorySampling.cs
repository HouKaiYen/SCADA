namespace Scada.Server.Modules.Acquisition.History;

/// <summary>
/// 數值點位實際採用的歷史儲存規則。ChangeBy 為變化門檻，0 為不依變化；
/// EveryChange 為只要數值不同就留存，不看門檻。
/// </summary>
internal sealed record HistorySampling(TimeSpan Period, double ChangeBy, bool EveryChange = false)
{
    public const int MinPeriodSec = 5;
    public const int MaxPeriodSec = 86_400;

    /// <summary>案場尚未設定時的預設。</summary>
    public static HistorySampling Default { get; } = new(TimeSpan.FromSeconds(60), 0);

    /// <summary>
    /// 水電表以外的數值點位：兩者都沒設定時不記錄（null）；只設定變化時不依週期。
    /// 門檻 0 為有變動就記錄，與水電表的「不依變化」不同，因為沒設定才代表不依變化。
    /// </summary>
    public static HistorySampling? ForPoint(int? periodSec, double? changeBy) =>
        periodSec is null && changeBy is null
            ? null
            : new(periodSec is int period ? TimeSpan.FromSeconds(period) : TimeSpan.MaxValue, changeBy ?? 0,
                changeBy == 0);

    public static bool IsPeriod(int seconds) => seconds is >= MinPeriodSec and <= MaxPeriodSec;

    /// <summary>
    /// kept 為上一筆留存的歷史；回傳這次的讀值是否也要留存：第一筆、品質改變、滿一個週期，
    /// 或數值與上一筆留存值的差距超過變化門檻。讀不到值的期間只記品質改變。
    /// </summary>
    public bool Keeps(PointSample? kept, double? value, string quality, DateTime sampledAt) =>
        kept is null || kept.Quality != quality
        || (value is double current && (sampledAt - kept.SampledAt >= Period
            || (kept.Value is double last
                && (EveryChange ? current != last : ChangeBy > 0 && Math.Abs(current - last) > ChangeBy))));
}
