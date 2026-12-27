namespace Scada.Server.Modules.Reliability.Calculation;

/// <summary>可靠度設定的填寫規則、時間精度與累計時段。</summary>
internal static class ReliabilityRules
{
    /// <summary>畫面不設定有效期限時使用；採集每半個期限補記一筆，通訊中斷則立即記錄。</summary>
    private const int DefaultValidForSeconds = 600;

    /// <summary>運轉與過載可用同一點位的不同值，不可是同一訊號。</summary>
    public static bool TryRead(ReliabilityService.BindingInput input, out double operatingValue, out double faultValue, out int validFor)
    {
        operatingValue = input.OperatingValue ?? double.NaN;
        faultValue = input.FaultValue ?? double.NaN;
        validFor = input.ValidForSeconds ?? DefaultValidForSeconds;
        return validFor is >= 1 and <= 86400 && double.IsFinite(operatingValue) && double.IsFinite(faultValue)
            && (input.OperatingPointId != input.FaultPointId || operatingValue != faultValue);
    }

    /// <summary>PostgreSQL 時間只到微秒。</summary>
    public static DateTime Now(TimeProvider clock)
    {
        DateTime current = clock.GetUtcNow().UtcDateTime;
        return current.AddTicks(-(current.Ticks % TimeSpan.TicksPerMicrosecond));
    }

    /// <summary>依生效時間排序的各版設定在查詢區間內各自涵蓋的時段。</summary>
    public static IEnumerable<(ReliabilityBinding Binding, DateTime From, DateTime To)> Periods(
        IReadOnlyList<ReliabilityBinding> revisions, DateTime fromUtc, DateTime toUtc)
    {
        for (int index = 0; index < revisions.Count; index++)
        {
            ReliabilityBinding binding = revisions[index];
            DateTime start = binding.EffectiveAt > fromUtc ? binding.EffectiveAt : fromUtc;
            DateTime end = index + 1 < revisions.Count && revisions[index + 1].EffectiveAt < toUtc
                ? revisions[index + 1].EffectiveAt : toUtc;
            // 等待重新選擇點位的期間不累計
            if (end > start && !binding.NeedsReselection)
            {
                yield return (binding, start, end);
            }
        }
    }
}
