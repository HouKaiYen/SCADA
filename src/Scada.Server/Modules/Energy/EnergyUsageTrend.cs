using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Energy;

internal sealed record EnergyUsageInterval(DateTime From, DateTime To, double? Usage, string Quality);

internal sealed record EnergyUsageTrend(double? Total, IReadOnlyList<EnergyUsageInterval> Intervals)
{
    public static EnergyUsageTrend Calculate(IReadOnlyList<PointSample> samples)
    {
        double? total = null;
        List<EnergyUsageInterval> intervals = [];
        for (int index = 1; index < samples.Count; index++)
        {
            PointSample previous = samples[index - 1];
            PointSample current = samples[index];
            double? usage = null;
            string quality = "missing";
            if (previous is { Quality: "good", Value: double start } && current is { Quality: "good", Value: double end }
                && double.IsFinite(start) && double.IsFinite(end) && start >= 0 && end >= 0)
            {
                if (end >= start)
                {
                    usage = end - start;
                    total = (total ?? 0) + usage;
                    quality = "good";
                }
                else
                {
                    quality = "counterDecreased";
                }
            }

            intervals.Add(new EnergyUsageInterval(previous.SampledAt, current.SampledAt, usage, quality));
        }

        return new EnergyUsageTrend(total, intervals);
    }
}
