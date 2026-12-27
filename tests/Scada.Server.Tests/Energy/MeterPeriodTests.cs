using Scada.Server.Modules.Energy.Usage;

namespace Scada.Server.Tests.Energy;

public sealed class MeterPeriodTests
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");

    /// <summary>台北 2026-12-25 14:30。</summary>
    private static readonly DateTime Now = new(2026, 12, 25, 6, 30, 0, DateTimeKind.Utc);

    private static DateTime Utc(int year, int month, int day, int hour) =>
        new(year, month, day, hour, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("day", 2026, 12, 24, 7, 3600)]
    [InlineData("week", 2026, 12, 18, 8, 14400)]
    [InlineData("month", 2026, 11, 25, 16, 86400)]
    public void RangesEndWithTheRunningSiteLocalBucket(string range, int year, int month, int day, int hour, int step)
    {
        MeterPeriod period = MeterPeriod.Of(range, Now, Taipei)!;
        Assert.Equal((Utc(year, month, day, hour), Now, TimeSpan.FromSeconds(step)), (period.From, period.To, period.Step));
    }

    [Fact]
    public void UnknownRangeIsRejected() => Assert.Null(MeterPeriod.Of("year", Now, Taipei));
}
