using Scada.Server.Modules.Licensing.Tracking;
using Scada.Server.Modules.Licensing;
using Xunit;

namespace Scada.Server.Tests.Licensing.Tracking;

// 規格 access-and-licensing：試用模式。
public sealed class TrialClockTests
{
    private static LicenseState State(int? limit, int used) => LicenseState.None with
    {
        Grant = limit is { } points ? new(2, "a", points, DateTimeOffset.UnixEpoch, null) : null,
        UsedPoints = used
    };

    [Fact]
    public void TrialEndsAfterTwoHoursOfUnlicensedRunning()
    {
        TrialClock clock = new TrialClock(TrialClock.Standard, TimeSpan.Zero)
            .Advance(true, TimeSpan.FromMinutes(119));
        Assert.Equal((false, TimeSpan.FromMinutes(1)), (clock.Ended, clock.Left));
        // 有授權的執行時間不計入
        clock = clock.Advance(false, TimeSpan.FromHours(100));
        Assert.False(clock.Ended);
        clock = clock.Advance(true, TimeSpan.FromMinutes(2));
        Assert.Equal((true, TimeSpan.Zero), (clock.Ended, clock.Left));
    }

    [Theory]
    [InlineData(null, 0, true)]
    [InlineData(100, 100, false)]
    [InlineData(100, 101, true)]
    public void MissingLicenseOrTooManyPointsMeansTrial(int? limit, int used, bool trial) =>
        Assert.Equal(trial, State(limit, used).IsTrial);
}
