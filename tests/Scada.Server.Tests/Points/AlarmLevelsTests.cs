using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Points;

public sealed class AlarmLevelsTests
{
    [Theory]
    [InlineData("重大", 1, 0)]
    [InlineData("一般", 3, 1)]
    [InlineData("提示", 5, 2)]
    public void NamePriorityAndUrgencyAgree(string level, short priority, int rank)
    {
        Assert.Equal(priority, AlarmLevels.PriorityOf(level));
        Assert.Equal(level, AlarmLevels.NameOf(priority));
        Assert.Equal(rank, AlarmLevels.RankOf(level));
        Assert.Equal(level, AlarmLevels.All[rank]);
        Assert.Equal(priority, AlarmLevels.Priorities[rank]);
    }

    [Fact]
    public void OtherPrioritiesHaveNoLevelAndNoLevelCountsAsNormal()
    {
        Assert.Null(AlarmLevels.NameOf(2));
        Assert.Equal(AlarmLevels.RankOf("一般"), AlarmLevels.RankOf(null));
    }
}
