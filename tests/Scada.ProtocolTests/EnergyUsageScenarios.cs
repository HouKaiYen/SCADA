using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Energy;

internal static class EnergyUsageScenarios
{
    public static void Run()
    {
        Guid point = Guid.NewGuid();
        DateTime start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        PointSample[] samples =
        [
            new(point, start, 100, "good"),
            new(point, start.AddHours(1), 105, "good"),
            new(point, start.AddHours(2), null, "communicationLost"),
            new(point, start.AddHours(3), 115, "good"),
            new(point, start.AddHours(4), 2, "good"),
            new(point, start.AddHours(5), 6, "good")
        ];
        EnergyUsageTrend trend = EnergyUsageTrend.Calculate(samples);
        if (trend.Total != 9 || trend.Intervals.Count != 5
            || trend.Intervals[1].Quality != "missing" || trend.Intervals[2].Usage is not null
            || trend.Intervals[3].Quality != "counterDecreased" || trend.Intervals[4].Usage != 4
            || EnergyUsageTrend.Calculate(samples[..1]).Total is not null)
        {
            throw new InvalidOperationException("Unexpected energy usage or quality.");
        }

        Console.WriteLine("PASS: energy-management / cumulative usage, outage and counter reset");
    }
}
