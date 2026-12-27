using Scada.Server.Modules.Points;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

// 點位設定變更後，警報要等採集用新設定跑完一輪才判斷，避免拿舊讀值產生假警報。
public sealed class AlarmSourceSettlingTests
{
    private static readonly Guid Rule = Guid.NewGuid();
    private static readonly Guid Point = Guid.NewGuid();
    private static readonly DateTime T0 = new(2026, 12, 23, 9, 0, 0, DateTimeKind.Utc);

    private static AlarmSource Source(DateTime changedAt, double activeValue = 1) =>
        new(Rule, Point, activeValue) { ChangedAt = changedAt };

    [Fact]
    public void NewSourceWaitsForSamplingRoundStartedAfterItWasSeen()
    {
        AlarmSourceSettling settling = new();
        settling.Observe([Source(T0)], now: T0.AddSeconds(1));

        Assert.False(settling.IsSettled(Point, lastRoundStartedAt: T0.AddSeconds(0.5)),
            "採集這一輪在看到變更前就開始，讀值可能還是舊設定");
        Assert.False(settling.IsSettled(Point, lastRoundStartedAt: T0.AddSeconds(1)), "與首次看到同時開始的一輪也不算");
        Assert.True(settling.IsSettled(Point, lastRoundStartedAt: T0.AddSeconds(1.5)));
    }

    [Fact]
    public void RecreatedSourceWaitsAgain()
    {
        AlarmSourceSettling settling = new();
        settling.Observe([Source(T0)], T0.AddSeconds(1));
        Assert.False(settling.IsSettled(Point, null), "還沒有任何一輪採集完成");
        settling.Observe([Source(T0)], T0.AddSeconds(3));
        Assert.True(settling.IsSettled(Point, T0.AddSeconds(2)));

        settling.Observe([Source(T0.AddSeconds(10))], T0.AddSeconds(11));
        Assert.False(settling.IsSettled(Point, T0.AddSeconds(10.5)), "重建來源（例如改了訊號反向）要重新等一輪");
        settling.Observe([Source(T0.AddSeconds(10))], T0.AddSeconds(20));
        Assert.True(settling.IsSettled(Point, T0.AddSeconds(12)), "沒有再變更就維持可判斷");
    }

    [Fact]
    public void PointWithSeveralSourcesUsesTheirNewestChange()
    {
        // 多狀態點位每個有等級的代碼一個來源，同一批建立但時間略有先後，不能因此一直重新計時
        AlarmSourceSettling settling = new();
        AlarmSource[] sources = [Source(T0, 1), Source(T0.AddTicks(30), 2)];
        settling.Observe(sources, T0.AddSeconds(1));
        settling.Observe([.. sources.Reverse()], T0.AddSeconds(2));
        Assert.True(settling.IsSettled(Point, T0.AddSeconds(1.5)));
    }

    [Fact]
    public void PointsStillWaitingForTheirConnectionDoNotHoldBackOthers()
    {
        Guid other = Guid.NewGuid();
        AlarmSourceSettling settling = new();
        settling.Observe([Source(T0), new AlarmSource(Rule, other, 1) { ChangedAt = T0 }], T0);
        SamplingRound round = new(T0.AddSeconds(1), new HashSet<Guid> { Point });

        Assert.False(settling.IsSettled(Point, round.StartedAtFor(Point)), "所屬連線還沒讀完");
        Assert.True(settling.IsSettled(other, round.StartedAtFor(other)));
    }
}
