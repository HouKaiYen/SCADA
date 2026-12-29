using System.Runtime.Versioning;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Audit;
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
        using (BlockWrites())
        {
            Exception error = Assert.ThrowsAny<Exception>(() => Setting.Write(true));
            Assert.True(error is IOException or UnauthorizedAccessException, error.ToString());
        }

        Assert.False(Setting.Read());
        Assert.Equal([File_], Directory.GetFiles(Path.GetDirectoryName(File_)!));
    }

    /// <summary>Windows 鎖住目的檔即無法取代；Linux 不受檔案鎖限制，改將資料夾設為唯讀。</summary>
    private IDisposable BlockWrites()
    {
        return OperatingSystem.IsWindows()
            ? new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.Read)
            : new ReadOnlyFolder(Path.GetDirectoryName(File_)!);
    }

    [UnsupportedOSPlatform("windows")]
    private sealed class ReadOnlyFolder : IDisposable
    {
        private readonly string _path;
        private readonly UnixFileMode _previous;

        public ReadOnlyFolder(string path)
        {
            _path = path;
            _previous = File.GetUnixFileMode(path);
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        }

        public void Dispose()
        {
            File.SetUnixFileMode(_path, _previous);
        }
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

    // 最近操作要看得出是開啟還是關閉
    [Theory]
    [InlineData(true, "開機自動啟動（開啟）")]
    [InlineData(false, "開機自動啟動（關閉）")]
    public async Task RecordSaysWhetherItWasTurnedOnOrOff(bool startsAtBoot, string expected)
    {
        HostController controller = Controller(installed: true);
        controller.UpdateStartup(new() { StartsAtBoot = startsAtBoot });
        string? target = controller.HttpContext.Items[AuditedOperationAttribute.TargetKey] as string;

        List<string?> names = await new AuditTargetNames([]).ResolveAsync([("startup-setting.update", target, null)], default);

        Assert.Equal([expected], names);
    }

    private HostController Controller(bool installed) =>
        new(new FakeServiceHost { Installed = installed }, Setting, null!, null!, null!, null!, null!)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };
}
