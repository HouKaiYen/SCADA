using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

public sealed class AlarmConditionTests
{
    private static readonly Guid Rule = Guid.NewGuid();
    private static readonly Guid Point = Guid.NewGuid();

    [Fact]
    public void EqualsComparesTheActiveValue()
    {
        AlarmSource source = new(Rule, Point, 1);
        Assert.True(AlarmWorker.Matches(source, 1), "等於警報值");
        Assert.False(AlarmWorker.Matches(source, 0), "不等於警報值");
        Assert.True(AlarmWorker.Matches(new AlarmSource(Rule, Point, 5), 5), "多狀態代碼");
    }

    [Fact]
    public void AboveAndBelowCompareTheThresholdStrictly()
    {
        AlarmSource above = new(Rule, Point, 0, "above", 28.5);
        Assert.True(AlarmWorker.Matches(above, 28.6), "高於門檻");
        Assert.False(AlarmWorker.Matches(above, 28.5), "等於門檻不算高於");
        Assert.False(AlarmWorker.Matches(above, 20), "低於門檻");
        AlarmSource below = new(Rule, Point, 0, "below", 20);
        Assert.True(AlarmWorker.Matches(below, 19.9), "低於門檻");
        Assert.False(AlarmWorker.Matches(below, 20), "等於門檻不算低於");
        Assert.False(AlarmWorker.Matches(new AlarmSource(Rule, Point, 0, "above", null), 100), "缺少門檻不成立");
    }
}
