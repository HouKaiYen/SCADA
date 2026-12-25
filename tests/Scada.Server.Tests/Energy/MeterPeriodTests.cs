using Scada.Server.Modules.Energy;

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
    public void BaselinesShiftByTheSameLengthOrOneYear()
    {
        MeterPeriod day = MeterPeriod.Of("day", Now, Taipei)!;
        Assert.Equal((Utc(2026, 12, 23, 7), Now.AddHours(-24)), (day.Previous.From, day.Previous.To));
        Assert.Equal((Utc(2025, 12, 24, 7), Now.AddYears(-1)), (day.LastYear.From, day.LastYear.To));
    }

    [Fact]
    public void UnknownRangeIsRejected() => Assert.Null(MeterPeriod.Of("year", Now, Taipei));

    [Fact]
    public void BillingMonthStartsAtSiteLocalMidnight() =>
        Assert.Equal(Utc(2026, 11, 30, 16), MeterPeriod.MonthStart(Now, Taipei));
}
