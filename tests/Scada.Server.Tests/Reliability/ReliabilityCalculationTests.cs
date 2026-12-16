using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Tests.Reliability;

public sealed class ReliabilityCalculationTests
{
    [Fact]
    public void OverlapWindowBoundariesSampleExpiryAndFormula()
    {
        DateTime start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        Guid operating = Guid.NewGuid();
        Guid fault = Guid.NewGuid();
        ReliabilityBinding binding = new(Guid.NewGuid(), start, operating, 1, fault, 1, 60);
        PointSample[] operatingSamples =
        [
            new(operating, start, 1, "good"),
            new(operating, start.AddSeconds(45), null, "communicationLost"),
            new(operating, start.AddSeconds(90), 0, "good"),
        ];
        PointSample[] faultSamples =
        [
            new(fault, start, 0, "good"),
            new(fault, start.AddSeconds(30), 1, "good"),
            new(fault, start.AddSeconds(90), 0, "good"),
        ];

        // 故障與遺失重疊的區間只計入 B 一次
        ReliabilityReport result = ReliabilityCalculation.Calculate(
            binding, start, start.AddSeconds(120), operatingSamples, faultSamples);
        Assert.Equal(TimeSpan.FromSeconds(30), result.Operating);
        Assert.Equal(TimeSpan.FromSeconds(60), result.FaultOrMissing);
        Assert.Equal(4, result.Intervals.Count);
        Assert.Equal("faultAndMissing", result.Intervals[2].State);

        // 查詢區間之前的最後一筆讀值也要納入
        ReliabilityReport clipped = ReliabilityCalculation.Calculate(
            binding, start.AddSeconds(20), start.AddSeconds(35), operatingSamples, faultSamples);
        Assert.Equal(TimeSpan.FromSeconds(10), clipped.Operating);
        Assert.Equal(TimeSpan.FromSeconds(5), clipped.FaultOrMissing);

        // 讀值過期後視為遺失
        ReliabilityReport expiry = ReliabilityCalculation.Calculate(
            binding, start, start.AddSeconds(90), [new(operating, start, 1, "good")], [new(fault, start, 0, "good")]);
        Assert.Equal(TimeSpan.FromSeconds(60), expiry.Operating);
        Assert.Equal(TimeSpan.FromSeconds(30), expiry.FaultOrMissing);

        (double OperatingHours, double FaultHours, double Expected)[] examples =
        [
            (0, 0, 100),
            (90, 10, 90),
            (100, 0, 100),
            (0, 10, 0),
            (0.5, 0, 100),
        ];
        foreach ((double operatingHours, double faultHours, double expected) in examples)
        {
            ReliabilityReport report = new(TimeSpan.FromHours(operatingHours), TimeSpan.FromHours(faultHours), []);
            Assert.Equal(expected, report.Percent, 10);
        }
    }
}
