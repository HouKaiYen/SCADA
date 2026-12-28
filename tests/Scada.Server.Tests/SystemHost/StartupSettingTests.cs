using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 規格 system-settings「開機自動啟動開關」。
public sealed class StartupSettingTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"scada-startup-{Guid.NewGuid():N}");

    private string File_ => Path.Combine(_folder, "startup", "startup.json");

    private StartupSettingFile Setting => new(File_);

    public void Dispose()
    {
        if (Directory.Exists(_folder))
        {
            Directory.Delete(_folder, recursive: true);
        }
    }

    [Fact]
    public void MissingSettingMeansEnabled() => Assert.True(Setting.Read());

    [Theory]
    [InlineData("")]
    [InlineData("{")]
    [InlineData("false")]
    [InlineData("{}")]
    [InlineData("""{"startsAtBoot":"false"}""")]
    public void DamagedSettingMeansEnabled(string content)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(File_)!);
        File.WriteAllText(File_, content);

        Assert.True(Setting.Read());
    }

    [Fact]
    public void UnreadableSettingMeansEnabled()
    {
        Setting.Write(false);
        using FileStream locked = new(File_, FileMode.Open, FileAccess.Read, FileShare.None);

        Assert.True(Setting.Read());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void WrittenSettingIsReadBack(bool startsAtBoot)
    {
        Setting.Write(!startsAtBoot);
        Setting.Write(startsAtBoot);

        Assert.Equal(startsAtBoot, Setting.Read());
        Assert.Equal([File_], Directory.GetFiles(Path.GetDirectoryName(File_)!));
    }

    [Fact]
    public void InterruptedWriteKeepsThePreviousSettingWithoutLeftovers()
    {
        Setting.Write(false);
        // 目的檔被鎖住時無法取代
        using (FileStream locked = new(File_, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            Exception error = Assert.ThrowsAny<Exception>(() => Setting.Write(true));
            Assert.True(error is IOException or UnauthorizedAccessException, error.ToString());
        }

        Assert.False(Setting.Read());
        Assert.Equal([File_], Directory.GetFiles(Path.GetDirectoryName(File_)!));
    }

    [Fact]
    public void ChangingTheSettingRequiresTheInstalledVersion()
    {
        IResult refused = Controller(installed: false).UpdateStartup(new() { StartsAtBoot = false });

        Assert.Equal(StatusCodes.Status409Conflict, Assert.IsType<ProblemHttpResult>(refused).StatusCode);
        Assert.False(File.Exists(File_));

        IResult accepted = Controller(installed: true).UpdateStartup(new() { StartsAtBoot = false });

        Assert.IsType<NoContent>(accepted);
        Assert.False(Setting.Read());
    }

    private HostController Controller(bool installed) =>
        new(new FakeServiceHost { Installed = installed }, Setting, null!, null!, null!, null!, null!)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };
}
