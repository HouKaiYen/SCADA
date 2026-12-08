using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Reliability;

internal static class ReliabilityScenarios
{
    public static void Verify()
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

        ReliabilityReport result = ReliabilityCalculation.Calculate(
            binding, start, start.AddSeconds(120), operatingSamples, faultSamples);
        if (result.Operating != TimeSpan.FromSeconds(30) || result.FaultOrMissing != TimeSpan.FromSeconds(60)
            || result.Intervals.Count != 4 || result.Intervals[2].State != "faultAndMissing")
        {
            throw new InvalidOperationException("Fault and missing intervals must contribute to B only once.");
        }

        ReliabilityReport clipped = ReliabilityCalculation.Calculate(
            binding, start.AddSeconds(20), start.AddSeconds(35), operatingSamples, faultSamples);
        if (clipped.Operating != TimeSpan.FromSeconds(10) || clipped.FaultOrMissing != TimeSpan.FromSeconds(5))
        {
            throw new InvalidOperationException("History should include samples immediately before the requested window.");
        }

        ReliabilityReport expiry = ReliabilityCalculation.Calculate(
            binding, start, start.AddSeconds(90), [new(operating, start, 1, "good")], [new(fault, start, 0, "good")]);
        if (expiry.Operating != TimeSpan.FromSeconds(60) || expiry.FaultOrMissing != TimeSpan.FromSeconds(30))
        {
            throw new InvalidOperationException("Expired readings must become missing.");
        }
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
            if (Math.Abs(report.Percent - expected) > 1e-10)
            {
                throw new InvalidOperationException("Incorrect reliability percentage.");
            }
        }
        Console.WriteLine("PASS: reliability-analysis / overlap, window boundaries, sample expiry and formula");
    }
}
