using Scada.Server.Modules.Energy;

namespace Scada.Server.Tests.Energy;

/// <summary>結果須與 web/src/features/energy/model/load-shedding-sim.ts 一致（情境同 load-shedding-sim.test.ts）。</summary>
public sealed class DemandSheddingSimulationTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
    // 門檻 450、復歸 400、卸載延遲 60 秒、復歸延遲 300 秒；各階段預估卸載 30、40、50 kW
    private static readonly DemandLimits Limits = new(450, 60, 400, 300);

    private static DemandStage[] Stages(int count = 3) =>
        [.. new[] { 30d, 40, 50 }.Take(count).Select(kilowatts => new DemandStage([Guid.NewGuid()]) { EstimatedKw = kilowatts })];

    private static DemandStageEvent[] Run(int count, params double?[] perMinute) =>
        DemandSheddingSimulation.Run(Limits, Stages(count),
            [.. perMinute.Select((value, minute) => new DemandReading(Start.AddMinutes(minute), value))]);

    private static string[] Kinds(DemandStageEvent[] events) => [.. events.Select(item => $"{item.Direction}{item.Stage}")];

    private static double?[] Repeat(double value, int count) => [.. Enumerable.Repeat<double?>(value, count)];

    [Fact]
    public void NothingIsShedBelowTheThreshold() => Assert.Empty(Run(3, 300, 400, 449, 440));

    [Fact]
    public void FirstStageShedsOnlyAfterTheDelay()
    {
        DemandStageEvent shed = Assert.Single(Run(3, 460, 460));
        Assert.Equal((1, "shed", Start.AddMinutes(1), 460d), (shed.Stage, shed.Direction, shed.At, shed.Kilowatts));
    }

    [Fact]
    public void StopsOnceTheReducedDemandIsBackUnderTheThreshold() =>
        Assert.Equal(["shed1"], Kinds(Run(3, Repeat(470, 5))));

    [Fact]
    public void ShedsTheNextStageAfterAnotherDelayWhileStillAbove() =>
        Assert.Equal(["shed1", "shed2"], Kinds(Run(3, Repeat(520, 5))));

    [Fact]
    public void NeverShedsMoreThanTheConfiguredStages()
    {
        Assert.Equal(["shed1", "shed2", "shed3"], Kinds(Run(3, Repeat(700, 8))));
        Assert.Equal(["shed1", "shed2"], Kinds(Run(2, Repeat(700, 8))));
    }

    [Fact]
    public void RestoresInReverseOrderEachAfterTheRestoreDelay()
    {
        DemandStageEvent[] events = Run(3, [.. Repeat(700, 8), .. Repeat(300, 20)]);
        Assert.Equal(["shed1", "shed2", "shed3", "restore3", "restore2", "restore1"], Kinds(events));
        Assert.Equal(TimeSpan.FromSeconds(300), events[4].At - events[3].At);
    }

    [Fact]
    public void DoesNotRestoreWhenAddingTheStageBackWouldReachTheRestoreValue()
    {
        // 第 1 階段卸載後有效需量 380，加回 30 kW 為 410，不低於復歸值 400
        Assert.Equal(["shed1"], Kinds(Run(3, [.. Repeat(470, 2), .. Repeat(410, 20)])));
    }

    [Fact]
    public void UnreadableDemandRestartsTheTimers()
    {
        DemandStageEvent shed = Assert.Single(Run(3, 460, null, 460, 460));
        Assert.Equal(Start.AddMinutes(3), shed.At);
    }

    [Fact]
    public void UnreadableDemandNeitherShedsNorRestores()
    {
        (DemandTimers next, DemandAction action, _) = DemandSheddingSimulation.Step(Limits, [30, 40], 2,
            new HashSet<int> { 1 }, new(null, Start), Start.AddHours(1), null);
        Assert.Equal((default(DemandTimers), DemandAction.None), (next, action));
    }

    [Fact]
    public void StagesBeyondTheConfiguredCountAreOnlyRestored()
    {
        (_, DemandAction action, int stage) = DemandSheddingSimulation.Step(Limits, [30, 40, 50], 2,
            new HashSet<int> { 1, 3 }, new(null, Start), Start.AddHours(1), 100);
        Assert.Equal((DemandAction.Restore, 3), (action, stage));
        (_, action, _) = DemandSheddingSimulation.Step(Limits, [30, 40, 50], 2, new HashSet<int> { 1, 2 },
            new(Start, null), Start.AddHours(1), 10000);
        Assert.Equal(DemandAction.None, action);
    }

    [Fact]
    public void FeedbackListsEveryDeviceOfTheStage()
    {
        DemandStage[] stages = Stages(2);
        DemandStageEvent[] events = DemandSheddingSimulation.Run(Limits, stages,
            [.. Enumerable.Range(0, 20).Select(minute => new DemandReading(Start.AddMinutes(minute), minute < 2 ? 470 : 100))]);
        Assert.Equal([true, false], events.Select(item => item.Feedback.Single().IsShed));
        Assert.All(events, item => Assert.Equal(stages[0].Devices[0], item.Feedback.Single().DeviceId));
    }
}
