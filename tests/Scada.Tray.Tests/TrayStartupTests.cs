using System.ServiceProcess;

namespace Scada.Tray.Tests;

public sealed class TrayStartupTests : IDisposable
{
    private readonly string directory = Directory.CreateTempSubdirectory("scada-tray-").FullName;
    private string SettingPath => Path.Combine(directory, "startup.json");

    public void Dispose() => Directory.Delete(directory, true);

    [Theory]
    [InlineData(new string[0], false, false)]
    [InlineData(new[] { "--open" }, true, false)]
    [InlineData(new[] { "--at-logon" }, false, true)]
    [InlineData(new[] { "--open", "--web-url", "https://scada.invalid/" }, true, false)]
    public void StartupFlagsAreParsed(string[] arguments, bool open, bool atLogon)
    {
        Assert.True(TrayOptions.TryParse(arguments, out TrayOptions? options));
        Assert.Equal((open, atLogon), (options!.Open, options.AtLogon));
    }

    [Theory]
    [InlineData("--unknown")]
    [InlineData("--web-url")]
    public void InvalidArgumentsAreRejected(string argument) => Assert.False(TrayOptions.TryParse([argument], out _));

    [Theory]
    [InlineData("{\"startsAtBoot\": false}", ServiceControllerStatus.Stopped, true)]
    [InlineData("{\"startsAtBoot\": false}", null, true)]
    [InlineData("{\"startsAtBoot\": false}", ServiceControllerStatus.Running, false)]
    [InlineData("{\"startsAtBoot\": false}", ServiceControllerStatus.StartPending, false)]
    [InlineData("{\"startsAtBoot\": true}", ServiceControllerStatus.Stopped, false)]
    [InlineData("{}", ServiceControllerStatus.Stopped, false)]
    [InlineData("[]", ServiceControllerStatus.Stopped, false)]
    [InlineData("損毀", ServiceControllerStatus.Stopped, false)]
    [InlineData(null, ServiceControllerStatus.Stopped, false)]
    public void LogonShowsNoIconOnlyWhenStoppedAndAutoStartIsOff(string? content, ServiceControllerStatus? status, bool exit)
    {
        if (content is not null)
        {
            File.WriteAllText(SettingPath, content);
        }
        Assert.Equal(exit, TrayStartup.ExitsAtLogon(new(status), SettingPath));
    }

    [Fact]
    public void OpenRequestStartsAStoppedServiceAndOpensWhenAvailable()
    {
        PendingOpen open = new();
        TrayReading stopped = new(TrayState.Stopped, null, false);
        Assert.Equal(OpenStep.Wait, open.Next(stopped, false));
        open.Request();
        Assert.Equal(OpenStep.Start, open.Next(stopped, false));
        Assert.Equal(OpenStep.Wait, open.Next(stopped, true));
        Assert.Equal(OpenStep.Wait, open.Next(new(TrayState.Starting, null, true), false));
        Assert.Equal(OpenStep.Open, open.Next(new(TrayState.Ready, null, true), false));
        Assert.Equal(OpenStep.Wait, open.Next(new(TrayState.Ready, null, true), false));
    }

    [Theory]
    [InlineData(nameof(TrayState.TrialEnded), true, nameof(OpenStep.Open))]
    [InlineData(nameof(TrayState.Failed), true, nameof(OpenStep.Fail))]
    public void OpenRequestEndsForRunningService(string state, bool running, string expected)
    {
        PendingOpen open = new();
        open.Request();
        Assert.Equal(Enum.Parse<OpenStep>(expected), open.Next(new(Enum.Parse<TrayState>(state), null, running), false));
    }

    [Fact]
    public void OpenRequestDoesNotStartTwice()
    {
        PendingOpen open = new();
        TrayReading stopped = new(TrayState.Stopped, null, false);
        open.Request();
        Assert.Equal(OpenStep.Start, open.Next(stopped, false));
        Assert.Equal(OpenStep.Fail, open.Next(stopped, false));
        Assert.Equal(OpenStep.Wait, open.Next(stopped, false));
    }

    [Fact]
    public void SecondInstanceAsksTheFirstToOpen()
    {
        string name = "Scada.Tray.Tests." + Guid.NewGuid().ToString("N");
        using SingleInstance first = new(name);
        using SingleInstance second = new(name);
        Assert.True(first.IsFirst);
        Assert.False(second.IsFirst);

        using ManualResetEventSlim opened = new();
        using IDisposable listening = first.Listen(opened.Set);
        second.SignalOpen();
        Assert.True(opened.Wait(TimeSpan.FromSeconds(5)), "The running instance did not receive the open request.");
    }
}
