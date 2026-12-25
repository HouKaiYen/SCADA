using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Reliability;

internal sealed record ReliabilityInterval(DateTime From, DateTime To, string State, DateTime BindingEffectiveAt);

/// <summary>Overload 是過載時間（B）；Offline 是離線或缺資料時間，不影響可靠度。</summary>
internal sealed record ReliabilityReport(TimeSpan Operating, TimeSpan Overload, TimeSpan Offline,
    IReadOnlyList<ReliabilityInterval> Intervals)
{
    public double Percent => Operating == TimeSpan.Zero && Overload == TimeSpan.Zero
        ? 100 : Operating.TotalSeconds / (Operating + Overload).TotalSeconds * 100;
}

internal static class ReliabilityCalculation
{
    public static ReliabilityReport Calculate(ReliabilityBinding binding, DateTime from, DateTime to,
        IReadOnlyList<PointSample> operating, IReadOnlyList<PointSample> fault)
    {
        TimeSpan normalOperating = TimeSpan.Zero;
        TimeSpan overload = TimeSpan.Zero;
        TimeSpan offline = TimeSpan.Zero;
        List<ReliabilityInterval> intervals = [];
        SampleCursor operatingCursor = new(operating, binding.ValidForSeconds);
        SampleCursor faultCursor = new(fault, binding.ValidForSeconds);

        DateTime time = from > binding.EffectiveAt ? from : binding.EffectiveAt;
        while (time < to)
        {
            double? operatingValue = operatingCursor.ValueAt(time);
            double? faultValue = faultCursor.ValueAt(time);
            bool missing = !operatingValue.HasValue || !faultValue.HasValue;
            bool isFault = faultValue == binding.FaultValue;
            DateTime next = operatingCursor.NextBoundary(time, faultCursor.NextBoundary(time, to));
            string state = (isFault, missing) switch
            {
                (true, true) => "faultAndMissing",
                (true, false) => "fault",
                (false, true) => "missing",
                _ => operatingValue == binding.OperatingValue ? "operating" : "stopped",
            };

            TimeSpan elapsed = next - time;
            if (isFault)
            {
                overload += elapsed;
            }
            else if (missing)
            {
                offline += elapsed;
            }
            else if (state == "operating")
            {
                normalOperating += elapsed;
            }

            if (intervals.Count > 0 && intervals[^1].State == state)
            {
                intervals[^1] = intervals[^1] with { To = next };
            }
            else
            {
                intervals.Add(new ReliabilityInterval(time, next, state, binding.EffectiveAt));
            }
            time = next;
        }

        return new ReliabilityReport(normalOperating, overload, offline, intervals);
    }

    private sealed class SampleCursor(IReadOnlyList<PointSample> samples, int validForSeconds)
    {
        private int nextIndex;
        private PointSample? latest;
        private DateTime validUntil;

        public double? ValueAt(DateTime time)
        {
            while (nextIndex < samples.Count && samples[nextIndex].SampledAt <= time)
            {
                latest = samples[nextIndex++];
                validUntil = latest.SampledAt.AddSeconds(validForSeconds);
            }

            return time < validUntil && latest is { Quality: "good", Value: double value } && double.IsFinite(value)
                ? value : null;
        }

        public DateTime NextBoundary(DateTime time, DateTime limit)
        {
            if (nextIndex < samples.Count && samples[nextIndex].SampledAt < limit)
            {
                limit = samples[nextIndex].SampledAt;
            }
            return time < validUntil && validUntil < limit ? validUntil : limit;
        }
    }
}
