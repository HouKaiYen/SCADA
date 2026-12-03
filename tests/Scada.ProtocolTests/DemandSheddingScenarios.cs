using Scada.Server.Modules.Energy;

internal static class DemandSheddingScenarios
{
    public static void Run()
    {
        DateTimeOffset start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
        DemandStage[] stages =
        [
            new(100, 90, TimeSpan.FromSeconds(2), [Guid.NewGuid()]),
            new(120, 110, TimeSpan.FromSeconds(2), [Guid.NewGuid()]),
            new(140, 130, TimeSpan.FromSeconds(2), [Guid.NewGuid()])
        ];
        DemandReading[] readings =
        [
            new(start, 145), new(start.AddSeconds(1), 95), new(start.AddSeconds(2), 145),
            new(start.AddSeconds(4), 145), new(start.AddSeconds(6), 145), new(start.AddSeconds(8), 145),
            new(start.AddSeconds(10), 80), new(start.AddSeconds(12), 80), new(start.AddSeconds(14), 80),
            new(start.AddSeconds(16), 80)
        ];
        DemandStageEvent[] defaults = new DemandSheddingSimulation(null, stages).Run(readings);
        Expect(defaults.Select(item => (item.Stage, item.Direction)).SequenceEqual(
            [(1, "shed"), (2, "shed"), (3, "shed"), (3, "restore"), (2, "restore"), (1, "restore")]));
        Expect(defaults[0].At == start.AddSeconds(4));
        Expect(defaults[0].Devices.SequenceEqual(stages[0].Devices));
        DemandStage[] shared = [stages[0], stages[1] with { Devices = stages[0].Devices }];
        DemandStageEvent[] sharedEvents = new DemandSheddingSimulation(2, shared).Run(readings);
        Expect(sharedEvents.Select(item => item.Feedback.Single().IsShed).SequenceEqual([true, true, true, false]));
        Expect(sharedEvents.All(item => item.Feedback.Single().DeviceId == stages[0].Devices[0]));
        DemandStageEvent[] two = new DemandSheddingSimulation(2, stages[..2]).Run(readings);
        Expect(two.Select(item => item.Stage).SequenceEqual([1, 2, 2, 1]));
        DemandStageEvent[] afterGap = new DemandSheddingSimulation(2, stages[..2]).Run(
            [new(start, 105), new(start.AddSeconds(1), null), new(start.AddSeconds(3), 105), new(start.AddSeconds(5), 105)]);
        Expect(afterGap.Single().At == start.AddSeconds(5));
        Expect(!DemandSheddingSimulation.CanReduce(stages, 2));
        Expect(DemandSheddingSimulation.CanReduce([stages[0], stages[1], stages[2] with { Devices = [] }], 2));
        Console.WriteLine("PASS: energy-management / default and two-stage simulation, delays, reverse restoration and reduction guard");
    }

    private static void Expect(bool condition)
    {
        if (!condition)
        {
            throw new InvalidOperationException("Unexpected demand shedding simulation result.");
        }
    }
}
