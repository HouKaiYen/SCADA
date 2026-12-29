using Scada.Server.Modules.Energy.DemandShedding;

namespace Scada.Server.Tests.Energy;

/// <summary>以逐分鐘的需量重播，驗證實際執行所用的卸載與復歸判斷。</summary>
public sealed class DemandSheddingRulesTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
    // 門檻 450、復歸 400、卸載延遲 60 秒、復歸延遲 300 秒；各階段預估卸載 30、40、50 kW
    private static readonly DemandLimits Limits = new(450, 60, 400, 300);

    private static readonly double[] Estimated = [30, 40, 50];

    private sealed record StageEvent(int Stage, string Direction, DateTimeOffset At, double Kilowatts);

    /// <summary>有效需量為實際需量扣除已卸載階段的預估卸載量。</summary>
    private static StageEvent[] Run(int count, params double?[] perMinute)
    {
        List<StageEvent> events = [];
        HashSet<int> shed = [];
        DemandTimers timers = default;
        foreach ((double? value, int minute) in perMinute.Select((value, minute) => (value, minute)))
        {
            DateTimeOffset at = Start.AddMinutes(minute);
            (timers, DemandAction action, int stage) = DemandSheddingRules.Step(Limits, Estimated, count, shed, timers, at,
                value - shed.Sum(number => Estimated[number - 1]));
            if (action == DemandAction.None)
            {
                continue;
            }

            bool sheds = action == DemandAction.Shed;
            _ = sheds ? shed.Add(stage) : shed.Remove(stage);
            events.Add(new StageEvent(stage, sheds ? DemandSheddingRules.Shed : DemandSheddingRules.Restore, at, value!.Value));
        }

        return [.. events];
    }

    private static string[] Kinds(StageEvent[] events) => [.. events.Select(item => $"{item.Direction}{item.Stage}")];

    private static double?[] Repeat(double value, int count) => [.. Enumerable.Repeat<double?>(value, count)];

    [Fact]
    public void NothingIsShedBelowTheThreshold() => Assert.Empty(Run(3, 300, 400, 449, 440));

    [Fact]
    public void FirstStageShedsOnlyAfterTheDelay()
    {
        StageEvent shed = Assert.Single(Run(3, 460, 460));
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
        StageEvent[] events = Run(3, [.. Repeat(700, 8), .. Repeat(300, 20)]);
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
        StageEvent shed = Assert.Single(Run(3, 460, null, 460, 460));
        Assert.Equal(Start.AddMinutes(3), shed.At);
    }

    [Fact]
    public void UnreadableDemandNeitherShedsNorRestores()
    {
        (DemandTimers next, DemandAction action, _) = DemandSheddingRules.Step(Limits, [30, 40], 2,
            new HashSet<int> { 1 }, new(null, Start), Start.AddHours(1), null);
        Assert.Equal((default(DemandTimers), DemandAction.None), (next, action));
    }

    [Fact]
    public void StagesBeyondTheConfiguredCountAreOnlyRestored()
    {
        (_, DemandAction action, int stage) = DemandSheddingRules.Step(Limits, [30, 40, 50], 2,
            new HashSet<int> { 1, 3 }, new(null, Start), Start.AddHours(1), 100);
        Assert.Equal((DemandAction.Restore, 3), (action, stage));
        (_, action, _) = DemandSheddingRules.Step(Limits, [30, 40, 50], 2, new HashSet<int> { 1, 2 },
            new(Start, null), Start.AddHours(1), 10000);
        Assert.Equal(DemandAction.None, action);
    }
}
