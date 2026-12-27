using Scada.Server.Modules.Reliability.Calculation;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Tests.Reliability.Calculation;

public sealed class ReliabilityCalculationTests
{
    private static readonly DateTime Start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void OverlapWindowBoundariesSampleExpiryAndFormula()
    {
        Guid operating = Guid.NewGuid();
        Guid fault = Guid.NewGuid();
        ReliabilityBinding binding = new(Guid.NewGuid(), Start, operating, 1, fault, 1, 60);
        PointSample[] operatingSamples =
        [
            new(operating, Start, 1, "good"),
            new(operating, Start.AddSeconds(45), null, "communicationLost"),
            new(operating, Start.AddSeconds(90), 0, "good"),
        ];
        PointSample[] faultSamples =
        [
            new(fault, Start, 0, "good"),
            new(fault, Start.AddSeconds(30), 1, "good"),
            new(fault, Start.AddSeconds(90), 0, "good"),
        ];

        // 過載與遺失重疊的區間只計入 B 一次
        ReliabilityReport result = ReliabilityCalculation.Calculate(
            binding, Start, Start.AddSeconds(120), operatingSamples, faultSamples);
        Assert.Equal(TimeSpan.FromSeconds(30), result.Operating);
        Assert.Equal(TimeSpan.FromSeconds(60), result.Overload);
        Assert.Equal(TimeSpan.Zero, result.Offline);
        Assert.Equal(4, result.Intervals.Count);
        Assert.Equal("faultAndMissing", result.Intervals[2].State);

        // 查詢區間之前的最後一筆讀值也要納入
        ReliabilityReport clipped = ReliabilityCalculation.Calculate(
            binding, Start.AddSeconds(20), Start.AddSeconds(35), operatingSamples, faultSamples);
        Assert.Equal(TimeSpan.FromSeconds(10), clipped.Operating);
        Assert.Equal(TimeSpan.FromSeconds(5), clipped.Overload);

        // 讀值過期後視為離線，不計入 A 或 B
        ReliabilityReport expiry = ReliabilityCalculation.Calculate(
            binding, Start, Start.AddSeconds(90), [new(operating, Start, 1, "good")], [new(fault, Start, 0, "good")]);
        Assert.Equal(TimeSpan.FromSeconds(60), expiry.Operating);
        Assert.Equal(TimeSpan.Zero, expiry.Overload);
        Assert.Equal(TimeSpan.FromSeconds(30), expiry.Offline);
        Assert.Equal("missing", expiry.Intervals[^1].State);
        Assert.Equal(100, expiry.Percent);

        (double OperatingHours, double OverloadHours, double OfflineHours, double Expected)[] examples =
        [
            (0, 0, 0, 100),
            (0, 0, 5, 100),
            (90, 10, 5, 90),
            (100, 0, 0, 100),
            (0, 10, 0, 0),
            (0.5, 0, 0, 100),
        ];
        foreach ((double operatingHours, double overloadHours, double offlineHours, double expected) in examples)
        {
            ReliabilityReport report = new(TimeSpan.FromHours(operatingHours), TimeSpan.FromHours(overloadHours),
                TimeSpan.FromHours(offlineHours), []);
            Assert.Equal(expected, report.Percent, 10);
        }
    }

    [Fact]
    public void OneMultiStatePointServesBothSignals()
    {
        Guid state = Guid.NewGuid();
        ReliabilityBinding binding = new(Guid.NewGuid(), Start, state, 1, state, 2, 60);
        PointSample[] samples = [new(state, Start, 1, "good"), new(state, Start.AddSeconds(20), 2, "good")];

        ReliabilityReport result = ReliabilityCalculation.Calculate(binding, Start, Start.AddSeconds(30), samples, samples);

        Assert.Equal(TimeSpan.FromSeconds(20), result.Operating);
        Assert.Equal(TimeSpan.FromSeconds(10), result.Overload);
    }
}
