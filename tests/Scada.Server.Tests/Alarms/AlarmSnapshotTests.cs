using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

public sealed class AlarmSnapshotTests
{
    private static readonly Guid Rule = Guid.NewGuid();
    private static readonly Guid Point = Guid.NewGuid();
    private static readonly Dictionary<long, string> NoCodes = [];

    [Fact]
    public void PointAlarmLevelsAreNamedFromPriority()
    {
        Assert.Equal("重大", AlarmSnapshots.LevelOf(1));
        Assert.Equal("一般", AlarmSnapshots.LevelOf(3));
        Assert.Equal("提示", AlarmSnapshots.LevelOf(5));
        Assert.Null(AlarmSnapshots.LevelOf(2));
    }

    [Fact]
    public void StateTextIsWhatTheCardShowsWhenTriggered()
    {
        Assert.Equal("故障", AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 1), "正常", "故障", null, NoCodes));
        Assert.Equal("正常", AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 0), "正常", "故障", null, NoCodes));
        Assert.Equal("過載", AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 2), null, null, null,
            new Dictionary<long, string> { [2] = "過載" }));
        Assert.Equal("高於 28.5°C", AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 0, "above", 28.5), null, null, "°C", NoCodes));
        Assert.Equal("低於 20cm", AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 0, "below", 20), null, null, "cm", NoCodes));
        Assert.Null(AlarmSnapshots.StateTextOf(new AlarmSource(Rule, Point, 1), "", "", null, NoCodes));
    }
}
