using Scada.Server.Modules.Energy.Usage;
using System.Globalization;

namespace Scada.Server.Tests.Energy;

public sealed class UsagePeriodTests
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");

    /// <summary>台北 2026-12-25 14:30。</summary>
    private static readonly DateTime Now = new(2026, 12, 25, 6, 30, 0, DateTimeKind.Utc);

    private static UsagePeriod? Of(string? from, string? to) => UsagePeriod.Of(
        from is null ? null : DateOnly.Parse(from, CultureInfo.InvariantCulture), to is null ? null : DateOnly.Parse(to, CultureInfo.InvariantCulture), Now, Taipei);

    [Fact]
    public void DaysCoverSiteLocalMidnightToMidnight()
    {
        UsagePeriod period = Of("2026-11-01", "2026-11-30")!;
        Assert.Equal(new DateTime(2026, 10, 31, 16, 0, 0, DateTimeKind.Utc), period.Start);
        Assert.True(period.End < new DateTime(2026, 11, 30, 16, 0, 0, DateTimeKind.Utc));
        Assert.Equal(30, period.Days);
    }

    [Fact]
    public void TodayOnlyCountsUntilNow() => Assert.Equal(Now, Of("2026-12-25", "2026-12-25")!.End);

    [Theory]
    [InlineData(null, "2026-12-01")]
    [InlineData("2026-12-01", null)]
    [InlineData("2026-12-02", "2026-12-01")]
    [InlineData("2026-12-01", "2026-12-26")]
    [InlineData("2025-12-24", "2026-12-25")]
    public void MissingReversedFutureOrTooLongPeriodsAreRejected(string? from, string? to) => Assert.Null(Of(from, to));

    [Fact]
    public void AFullLeapYearIsAccepted() => Assert.Equal(366, Of("2024-01-01", "2024-12-31")!.Days);

    [Fact]
    public void DailyAndHourlyUsageFollowSiteLocalTime()
    {
        UsagePeriod period = Of("2026-11-01", "2026-11-03")!;
        DateTime At(int day, int hour) => TimeZoneInfo.ConvertTimeToUtc(new DateTime(2026, 11, day, hour, 0, 0), Taipei);
        UsageBreakdown usage = period.Summarize([new(At(1, 8), 10), new(At(2, 8), 20), new(At(2, 20), 5)]);
        Assert.Equal(35, usage.Total);
        Assert.Equal([10, 25, null], usage.Days);
        Assert.Equal(24, usage.Hours.Length);
        Assert.Equal((15, 5, null), (usage.Hours[8], usage.Hours[20], usage.Hours[0]));
    }

    [Fact]
    public void NoReadingsMeansNoTotal() => Assert.Null(Of("2026-11-01", "2026-11-03")!.Summarize([]).Total);

    [Fact]
    public void CustomDateRangeIsPreferredOverShortcutRange()
    {
        UsagePeriod period = UsagePeriod.ForUsage(DateOnly.Parse("2026-12-01", CultureInfo.InvariantCulture),
            DateOnly.Parse("2026-12-03", CultureInfo.InvariantCulture), Now, Taipei)!;

        Assert.Equal(new DateOnly(2026, 12, 1), period.From);
        Assert.Equal(new DateOnly(2026, 12, 3), period.To);
        Assert.Equal(3, period.Days);
    }

    [Theory]
    [InlineData(null, "2026-12-03")]
    [InlineData("2026-12-03", null)]
    [InlineData("2026-12-04", "2026-12-03")]
    [InlineData("2026-12-01", "2026-12-26")]
    [InlineData("2025-12-24", "2026-12-25")]
    public void InvalidCustomDateRangeIsRejected(string? from, string? to) =>
        Assert.Null(UsagePeriod.ForUsage(Parse(from), Parse(to), Now, Taipei));

    private static DateOnly? Parse(string? value) => value is null ? null : DateOnly.Parse(value, CultureInfo.InvariantCulture);

    [Theory]
    [InlineData("2026-11", true)]
    [InlineData("2026-12", true)]
    [InlineData("2027-01", false)]
    [InlineData("2026-13", false)]
    [InlineData("abc", false)]
    public void BillingMonthMustHaveStarted(string month, bool accepted) =>
        Assert.Equal(accepted, UsagePeriod.OfMonth(month, Now, Taipei) is not null);
}
