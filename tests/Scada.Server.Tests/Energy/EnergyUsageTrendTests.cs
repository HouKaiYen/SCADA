using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Energy;

namespace Scada.Server.Tests.Energy;

public sealed class EnergyUsageTrendTests
{
    [Fact]
    public void CumulativeUsageHandlesOutageAndCounterReset()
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
        Assert.Equal(9, trend.Total);
        Assert.Equal(5, trend.Intervals.Count);
        Assert.Equal("missing", trend.Intervals[1].Quality);
        Assert.Null(trend.Intervals[2].Usage);
        Assert.Equal("counterDecreased", trend.Intervals[3].Quality);
        Assert.Equal(4, trend.Intervals[4].Usage);
        Assert.Null(EnergyUsageTrend.Calculate(samples[..1]).Total);
    }
}
