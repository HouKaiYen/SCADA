using Scada.Server.Modules.Energy;

namespace Scada.Server.Tests.Energy;

public sealed class DemandSheddingSimulationTests
{
    [Fact]
    public void DefaultAndTwoStageSimulationHonourDelaysAndRestoreInReverse()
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
        Assert.Equal([(1, "shed"), (2, "shed"), (3, "shed"), (3, "restore"), (2, "restore"), (1, "restore")],
            defaults.Select(item => (item.Stage, item.Direction)));
        Assert.Equal(start.AddSeconds(4), defaults[0].At);
        Assert.Equal(stages[0].Devices, defaults[0].Devices);

        DemandStage[] shared = [stages[0], stages[1] with { Devices = stages[0].Devices }];
        DemandStageEvent[] sharedEvents = new DemandSheddingSimulation(2, shared).Run(readings);
        Assert.Equal([true, true, true, false], sharedEvents.Select(item => item.Feedback.Single().IsShed));
        Assert.All(sharedEvents, item => Assert.Equal(stages[0].Devices[0], item.Feedback.Single().DeviceId));

        DemandStageEvent[] two = new DemandSheddingSimulation(2, stages[..2]).Run(readings);
        Assert.Equal([1, 2, 2, 1], two.Select(item => item.Stage));
        DemandStageEvent[] afterGap = new DemandSheddingSimulation(2, stages[..2]).Run(
            [new(start, 105), new(start.AddSeconds(1), null), new(start.AddSeconds(3), 105), new(start.AddSeconds(5), 105)]);
        Assert.Equal(start.AddSeconds(5), Assert.Single(afterGap).At);
    }
}
