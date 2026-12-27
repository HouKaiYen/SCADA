using Scada.Server.Modules.Alarms.Detection;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Acquisition;

public sealed class ReadingWatchTests
{
    private static readonly DateTime Start = new(2026, 12, 27, 8, 0, 0, DateTimeKind.Utc);
    private readonly Guid used = Guid.NewGuid();
    private readonly Guid other = Guid.NewGuid();
    private readonly FakeTimeProvider clock = new();
    private readonly CurrentReadings readings = new();

    [Fact]
    public void OnlyJudgesAgainWhenAUsedReadingOrTheSettingsMayHaveChanged()
    {
        ReadingWatch watch = new(readings, clock, TimeSpan.FromSeconds(5));
        Read(used, 1);
        Assert.False(watch.IsUnchanged(Round(0), [used]));

        watch.Judged(Round(0), [used]);
        Read(other, 9);
        Assert.True(watch.IsUnchanged(Round(0), [used]));

        Read(used, 2);
        Assert.False(watch.IsUnchanged(Round(0), [used]));

        watch.Judged(Round(0), [used]);
        Assert.False(watch.IsUnchanged(Round(1), [used]));
        Assert.False(watch.IsUnchanged(null, [used]));

        clock.Advance(TimeSpan.FromSeconds(5));
        Assert.False(watch.IsUnchanged(Round(0), [used]));
    }

    [Fact]
    public void ResetMakesTheNextCheckJudgeAgain()
    {
        ReadingWatch watch = new(readings, clock, TimeSpan.FromSeconds(5));
        watch.Judged(Round(0), [used]);
        watch.Reset();
        Assert.False(watch.IsUnchanged(Round(0), [used]));
    }

    private void Read(Guid point, double value) => readings.Apply([new PointSample(point, Start, value, "good")]);

    private static SamplingRound Round(int second) => new(Start.AddSeconds(second), new HashSet<Guid>());
}
