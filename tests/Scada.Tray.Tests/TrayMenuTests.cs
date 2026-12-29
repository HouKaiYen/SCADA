namespace Scada.Tray.Tests;

internal static class Samples
{
    public static HostStatus Host { get; } = new(true, ["192.168.1.10", "10.0.0.5"], null, 443,
        new HostLicense(false, null, 80, 100), "1.2.3");
}

public sealed class TrayMenuTests
{
    [Theory]
    [InlineData(nameof(TrayState.Ready), "SCADA：正常運行")]
    [InlineData(nameof(TrayState.Starting), "SCADA：啟動中")]
    [InlineData(nameof(TrayState.Stopped), "SCADA：已停止")]
    [InlineData(nameof(TrayState.Failed), "SCADA：服務異常")]
    [InlineData(nameof(TrayState.TrialEnded), "SCADA：試用已結束，監控已停止")]
    public void TooltipShowsOnlyTheState(string state, string expected) =>
        Assert.Equal(expected, TrayMenu.Tooltip(Enum.Parse<TrayState>(state)));

    [Fact]
    public void LicensedHostShowsVersionAddressesPortAndPoints() =>
        Assert.Equal(["SCADA：正常運行", "版本：1.2.3", "內網 IP：192.168.1.10、10.0.0.5", "對外 IP：未開放",
            "連接埠：443（網頁與後端共用）", "授權 100 點，已用 80，剩 20"], Info(Samples.Host));

    [Fact]
    public void ExternalAddressActualPortAndMissingInternalAddressAreShown()
    {
        IReadOnlyList<string> lines = Info(Samples.Host with { InternalAddresses = [], ExternalAddress = "203.0.113.10", Port = 8443 });
        Assert.Equal(["內網 IP：未開放", "對外 IP：203.0.113.10", "連接埠：8443（網頁與後端共用）"], lines.Skip(2).Take(3));
    }

    [Theory]
    [InlineData(5700, null, "試用剩 1 小時 35 分", "未授權，已用 80 點")]
    [InlineData(300, 50, "試用剩 5 分", "授權 50 點，已用 80 點，超過授權點數")]
    [InlineData(null, null, "試用不限時間", "未授權，已用 80 點")]
    public void TrialShowsRemainingTimeAndUsedPoints(int? seconds, int? limit, string time, string points)
    {
        IReadOnlyList<string> lines = Info(Samples.Host with { License = new(true, seconds, 80, limit) });
        Assert.Equal([time, points], lines.Skip(5));
    }

    [Fact]
    public void EndedTrialShowsNoRemainingTime()
    {
        HostStatus ended = Samples.Host with { Running = false, License = new(true, 0, 80, null) };
        IReadOnlyList<string> lines = TrayMenu.Info(new(TrayState.TrialEnded, ended, true), "1.2.3");
        Assert.Equal(["SCADA：試用已結束，監控已停止", "版本：1.2.3"], lines.Take(2));
        Assert.Equal(["未授權，已用 80 點"], lines.Skip(5));
    }

    [Theory]
    [InlineData(nameof(TrayState.Failed), true, "SCADA：服務異常")]
    [InlineData(nameof(TrayState.Stopped), false, "SCADA：已停止")]
    public void UnansweredServerShowsStateAndTrayVersion(string state, bool running, string expectedState) =>
        Assert.Equal([expectedState, "版本：1.0.0"],
            TrayMenu.Info(new(Enum.Parse<TrayState>(state), null, running), "1.0.0"));

    [Fact]
    public void ReadsCleanSoftwareVersionFromTrayAssembly()
    {
        string version = TrayMenu.ReadVersion(typeof(TrayMenu).Assembly);
        Assert.False(string.IsNullOrWhiteSpace(version));
        Assert.DoesNotContain('+', version);
    }

    [Theory]
    [InlineData(nameof(TrayState.Ready), true)]
    [InlineData(nameof(TrayState.TrialEnded), true)]
    [InlineData(nameof(TrayState.Failed), true)]
    [InlineData(nameof(TrayState.Starting), false)]
    public void RunningServiceOffersOpenRestartQuit(string state, bool canControl) =>
        Assert.Equal([new(TrayCommand.Open, "開啟 SCADA", true), new(TrayCommand.Restart, "重新啟動 SCADA", canControl),
            new(TrayCommand.Quit, "結束 SCADA", canControl)],
            TrayMenu.Commands(new(Enum.Parse<TrayState>(state), null, true)));

    [Theory]
    [InlineData(nameof(TrayState.Stopped))]
    [InlineData(nameof(TrayState.Failed))]
    public void StoppedServiceOffersOnlyStart(string state) =>
        Assert.Equal([new TrayMenuItem(TrayCommand.Start, "啟動 SCADA", true)],
            TrayMenu.Commands(new(Enum.Parse<TrayState>(state), null, false)));

    private static IReadOnlyList<string> Info(HostStatus host) => TrayMenu.Info(new(TrayState.Ready, host, true), "1.0.0");
}
