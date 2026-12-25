namespace Scada.Server.Modules.Acquisition;

/// <summary>水電表點位實際採用的歷史儲存規則。</summary>
internal sealed record MeterSampling(TimeSpan Period, double ChangeBy)
{
    public const int MinPeriodSec = 5;
    public const int MaxPeriodSec = 86_400;

    /// <summary>案場尚未設定時的預設。</summary>
    public static MeterSampling Default { get; } = new(TimeSpan.FromSeconds(60), 0);

    public static bool IsPeriod(int seconds) => seconds is >= MinPeriodSec and <= MaxPeriodSec;

    /// <summary>
    /// kept 為上一筆留存的歷史；回傳這次的讀值是否也要留存：第一筆、品質改變、滿一個週期，
    /// 或數值與上一筆留存值的差距超過變化門檻（0 為不依變化）。讀不到值的期間只記品質改變。
    /// </summary>
    public bool Keeps(PointSample? kept, double? value, string quality, DateTime sampledAt) =>
        kept is null || kept.Quality != quality
        || (value is double current && (sampledAt - kept.SampledAt >= Period
            || (ChangeBy > 0 && kept.Value is double last && Math.Abs(current - last) > ChangeBy)));
}
