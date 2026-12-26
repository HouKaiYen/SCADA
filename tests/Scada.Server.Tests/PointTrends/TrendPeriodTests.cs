using Scada.Server.Modules.PointTrends;

namespace Scada.Server.Tests.PointTrends;

public sealed class TrendPeriodTests
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");
    private static readonly DateTime Now = new(2026, 12, 27, 4, 30, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("day", "2026-12-26T00:00", "2026-12-27T00:00", 288)]
    [InlineData("month", "2026-12-01T00:00", "2027-01-01T00:00", 744)]
    [InlineData("year", "2026-01-01T00:00", "2027-01-01T00:00", 365)]
    public void CoversTheWholePeriodInSiteTime(string period, string from, string to, int buckets)
    {
        TrendPeriod found = TrendPeriod.Of(period, new DateOnly(2026, 12, 26), Now, Taipei)!;

        Assert.Equal(DateTime.Parse(from, System.Globalization.CultureInfo.InvariantCulture), TimeZoneInfo.ConvertTimeFromUtc(found.From, Taipei));
        Assert.Equal(DateTime.Parse(to, System.Globalization.CultureInfo.InvariantCulture), TimeZoneInfo.ConvertTimeFromUtc(found.To, Taipei));
        Assert.Equal(buckets, found.Buckets.Count);
        Assert.Equal(found.From, found.Buckets[0]);
    }

    [Fact]
    public void ACurrentPeriodIsOnlyReadUntilNow()
    {
        Assert.Equal(Now, TrendPeriod.Of("day", new DateOnly(2026, 12, 27), Now, Taipei)!.ReadTo);
        TrendPeriod past = TrendPeriod.Of("day", new DateOnly(2026, 12, 26), Now, Taipei)!;
        Assert.Equal(past.To, past.ReadTo);
    }

    [Theory]
    [InlineData("day", 2026, 12, 28)]
    [InlineData("month", 2027, 1, 1)]
    [InlineData("year", 2027, 1, 1)]
    [InlineData("week", 2026, 12, 1)]
    [InlineData("day", 1, 1, 1)]
    [InlineData("year", 9999, 1, 1)]
    public void FutureUnknownAndUnrepresentablePeriodsAreRejected(string period, int year, int month, int day) =>
        Assert.Null(TrendPeriod.Of(period, new DateOnly(year, month, day), Now, Taipei));

    [Fact]
    public void DaysWithClockChangesKeepTheirRealLength()
    {
        TimeZoneInfo newYork = TimeZoneInfo.FindSystemTimeZoneById("America/New_York");
        Assert.Equal(23 * 12, TrendPeriod.Of("day", new DateOnly(2026, 3, 8), Now, newYork)!.Buckets.Count);
        Assert.Equal(365, TrendPeriod.Of("year", new DateOnly(2026, 3, 8), Now, newYork)!.Buckets.Count);
    }
}
