using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Tests.Acquisition;

public sealed class HistorySamplingTests
{
    private static readonly DateTime Start = new(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
    private static readonly HistorySampling Minute = new(TimeSpan.FromSeconds(60), 2);

    private static bool Keeps(HistorySampling rule, double? value, string quality, int seconds) =>
        rule.Keeps(new PointSample(Guid.Empty, Start, 100, "good"), value, quality, Start.AddSeconds(seconds));

    [Fact]
    public void FirstReadingIsKept() => Assert.True(Minute.Keeps(null, 1, "good", Start));

    [Theory]
    [InlineData(59, 100, false)]
    [InlineData(60, 100, true)]
    [InlineData(5, 102, false)]
    [InlineData(5, 102.1, true)]
    [InlineData(5, 97.9, true)]
    public void GoodReadingsFollowPeriodAndChangeThreshold(int seconds, double value, bool kept) =>
        Assert.Equal(kept, Keeps(Minute, value, "good", seconds));

    [Fact]
    public void ZeroThresholdOnlyUsesPeriod() =>
        Assert.False(Keeps(Minute with { ChangeBy = 0 }, 500, "good", 5));

    [Theory]
    [InlineData(5, 100, false)]
    [InlineData(5, 100.01, true)]
    [InlineData(90000, 100, false)]
    public void PointsRecordedOnlyOnChangeKeepEveryDifferentValue(int seconds, double value, bool kept) =>
        Assert.Equal(kept, Keeps(HistorySampling.ForPoint(null, 0)!, value, "good", seconds));

    [Theory]
    [InlineData(29, 500, false)]
    [InlineData(30, 100, true)]
    public void PointsRecordedOnlyByPeriodIgnoreChanges(int seconds, double value, bool kept) =>
        Assert.Equal(kept, Keeps(HistorySampling.ForPoint(30, null)!, value, "good", seconds));

    [Theory]
    [InlineData(5, 103, true)]
    [InlineData(5, 102, false)]
    [InlineData(30, 100, true)]
    public void PointsCanCombinePeriodAndThreshold(int seconds, double value, bool kept) =>
        Assert.Equal(kept, Keeps(HistorySampling.ForPoint(30, 2)!, value, "good", seconds));

    [Fact]
    public void PointsWithoutSettingsAreNotRecorded() => Assert.Null(HistorySampling.ForPoint(null, null));

    [Fact]
    public void QualityChangeIsAlwaysKept()
    {
        Assert.True(Keeps(Minute, null, "communicationLost", 1));
        Assert.False(Minute.Keeps(new PointSample(Guid.Empty, Start, null, "communicationLost"), null,
            "communicationLost", Start.AddHours(1)));
    }
}
