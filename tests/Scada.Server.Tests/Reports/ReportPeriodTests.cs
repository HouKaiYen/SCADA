using System.Globalization;
using Scada.Server.Modules.Reports;

namespace Scada.Server.Tests.Reports;

public sealed class ReportPeriodTests
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");

    /// <summary>2026-12-27 10:00（台北）。</summary>
    private static readonly DateTime Now = new(2026, 12, 27, 2, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("day", "2026-12-27", "2026-12-27")]
    [InlineData("month", "2026-12-01", "2026-12-31")]
    [InlineData("year", "2026-01-01", "2026-12-31")]
    public void PeriodsCoverWholeSiteDays(string kind, string from, string to)
    {
        ReportPeriod period = ReportPeriod.Of(kind, new(2026, 12, 27), Now, Taipei)!;

        Assert.Equal((DateOnly.Parse(from, CultureInfo.InvariantCulture), DateOnly.Parse(to, CultureInfo.InvariantCulture)), (period.From, period.To));
        Assert.True(period.Ongoing);
        Assert.Equal(Now, period.Until);
    }

    [Fact]
    public void FinishedPeriodsReadToTheirEnd()
    {
        ReportPeriod period = ReportPeriod.Of("month", new(2026, 11, 15), Now, Taipei)!;

        Assert.False(period.Ongoing);
        Assert.Equal(new DateTime(2026, 10, 31, 16, 0, 0, DateTimeKind.Utc), period.Start);
        Assert.Equal(new DateTime(2026, 11, 30, 16, 0, 0, DateTimeKind.Utc), period.Until);
    }

    [Theory]
    [InlineData("day", "2026-12-28")]
    [InlineData("month", "2027-01-01")]
    [InlineData("week", "2026-12-01")]
    public void FutureAndUnknownPeriodsAreRejected(string kind, string date) =>
        Assert.Null(ReportPeriod.Of(kind, DateOnly.Parse(date, CultureInfo.InvariantCulture), Now, Taipei));
}
