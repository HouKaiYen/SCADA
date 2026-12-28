using System.ServiceProcess;

namespace Scada.Tray.Tests;

public sealed class TrayHealthTests
{
    private readonly ManualClock clock = new();

    // TrayState 為 internal，測試資料以名稱傳入
    [Theory]
    [InlineData(ServiceControllerStatus.StartPending, 0, false, nameof(TrayState.Starting), false, true)]
    [InlineData(ServiceControllerStatus.ContinuePending, 0, false, nameof(TrayState.Starting), false, true)]
    [InlineData(ServiceControllerStatus.Running, 0, true, nameof(TrayState.Ready), true, true)]
    [InlineData(ServiceControllerStatus.Running, 0, false, nameof(TrayState.Starting), true, true)]
    [InlineData(ServiceControllerStatus.Stopped, 0, true, nameof(TrayState.Stopped), false, false)]
    [InlineData(ServiceControllerStatus.StopPending, 0, true, nameof(TrayState.Stopped), false, false)]
    [InlineData(ServiceControllerStatus.Stopped, 1067, true, nameof(TrayState.Failed), false, false)]
    [InlineData(null, 0, true, nameof(TrayState.Failed), false, false)]
    public async Task StateFollowsServiceAndHealthProbe(ServiceControllerStatus? service, int exitCode, bool healthy,
        string expected, bool expectedProbe, bool expectedRunning)
    {
        bool consulted = false;
        TrayReading actual = await new TrayHealth(clock).ReadAsync(new ServiceSnapshot(service, exitCode), _ =>
        {
            consulted = true;
            return Task.FromResult(healthy);
        }, _ => Task.FromResult<HostStatus?>(null), CancellationToken.None);

        Assert.Equal(Enum.Parse<TrayState>(expected), actual.State);
        Assert.Equal(expectedProbe, consulted);
        Assert.Equal(expectedRunning, actual.ServiceRunning);
    }

    [Fact]
    public async Task RunningButUnhealthyBeyondStartingPeriodIsFailed()
    {
        TrayHealth health = new(clock);
        ServiceSnapshot running = new(ServiceControllerStatus.Running);
        Assert.Equal(TrayState.Starting, (await Read(health, running, false)).State);
        clock.Advance(TrayHealth.StartingPeriod + TimeSpan.FromSeconds(1));
        TrayReading late = await Read(health, running, false);
        Assert.Equal(TrayState.Failed, late.State);
        Assert.True(late.ServiceRunning);

        // 服務停止後重新計時
        await Read(health, new(ServiceControllerStatus.Stopped), false);
        Assert.Equal(TrayState.Starting, (await Read(health, running, false)).State);
    }

    [Fact]
    public async Task EndedTrialIsNotReportedAsNormal()
    {
        HostStatus ended = Samples.Host with { Running = false };
        TrayReading reading = await new TrayHealth(clock).ReadAsync(new(ServiceControllerStatus.Running),
            _ => Task.FromResult(true), _ => Task.FromResult<HostStatus?>(ended), CancellationToken.None);
        Assert.Equal(TrayState.TrialEnded, reading.State);
        Assert.Same(ended, reading.Host);
    }

    [Fact]
    public void EachStatusKindHasDistinctNotificationIcon() =>
        Assert.Equal(4, Enum.GetValues<TrayState>().Select(state => TrayApplication.Symbol(state).Handle)
            .Distinct().Count());

    [Fact]
    public void ConfiguredWebUrlSetsProbeUrlsAndBrowserLaunch()
    {
        Assert.True(TrayOptions.TryParse(["--web-url", "https://scada.invalid/"], out TrayOptions? options));
        Assert.NotNull(options);
        Assert.Equal("https://scada.invalid/api/health", options.HealthUrl.AbsoluteUri);
        Assert.Equal("https://scada.invalid/api/host-status", options.HostStatusUrl.AbsoluteUri);
        Assert.True(options.CreateWebLaunch() is { UseShellExecute: true, FileName: "https://scada.invalid/" },
            "The configured web URL does not open in the default browser.");
    }

    private static Task<TrayReading> Read(TrayHealth health, ServiceSnapshot service, bool healthy) =>
        health.ReadAsync(service, _ => Task.FromResult(healthy), _ => Task.FromResult<HostStatus?>(null), CancellationToken.None);

    private sealed class ManualClock : TimeProvider
    {
        private DateTimeOffset now = DateTimeOffset.UnixEpoch;
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(TimeSpan span) => now += span;
    }
}
