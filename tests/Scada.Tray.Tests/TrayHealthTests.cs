using System.ServiceProcess;

namespace Scada.Tray.Tests;

public sealed class TrayHealthTests
{
    // TrayStatus 為 internal，測試資料以名稱傳入
    [Theory]
    [InlineData(ServiceControllerStatus.StartPending, false, nameof(TrayStatus.Starting), false)]
    [InlineData(ServiceControllerStatus.ContinuePending, false, nameof(TrayStatus.Starting), false)]
    [InlineData(ServiceControllerStatus.Running, true, nameof(TrayStatus.Ready), true)]
    [InlineData(ServiceControllerStatus.Running, false, nameof(TrayStatus.Unavailable), true)]
    [InlineData(ServiceControllerStatus.Stopped, true, nameof(TrayStatus.Unavailable), false)]
    [InlineData(null, true, nameof(TrayStatus.Unavailable), false)]
    public async Task StatusFollowsServiceStateAndHealthProbe(ServiceControllerStatus? service, bool healthy,
        string expected, bool expectedProbe)
    {
        bool consulted = false;
        TrayStatus actual = await TrayHealth.ReadAsync(service, _ =>
        {
            consulted = true;
            return Task.FromResult(healthy);
        }, CancellationToken.None);
        Assert.Equal(Enum.Parse<TrayStatus>(expected), actual);
        Assert.Equal(expectedProbe, consulted);
    }

    [Fact]
    public void EachStatusHasDistinctNotificationIcon() =>
        Assert.Equal(3, Enum.GetValues<TrayStatus>().Select(status => TrayApplication.Describe(status).Symbol.Handle)
            .Distinct().Count());

    [Fact]
    public void ConfiguredWebUrlSetsHealthUrlAndBrowserLaunch()
    {
        Assert.True(TrayOptions.TryParse(["--web-url", "https://scada.invalid/"], out TrayOptions? options));
        Assert.NotNull(options);
        Assert.Equal("https://scada.invalid/api/health", options.HealthUrl.AbsoluteUri);
        Assert.True(options.CreateWebLaunch() is { UseShellExecute: true, FileName: "https://scada.invalid/" },
            "The configured web URL does not open in the default browser.");
    }
}
