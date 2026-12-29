using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 規格 system-settings「開機自動啟動開關」：開機工作依設定決定是否啟動服務。
public sealed class StartAtBootTests : IDisposable
{
    private sealed class Services(Exception? failure = null) : IServiceControl
    {
        public List<string> Started { get; } = [];

        public void Start(string serviceName)
        {
            if (failure is not null)
            {
                throw failure;
            }
            Started.Add(serviceName);
        }
    }

    private readonly string _file = Path.Combine(Path.GetTempPath(), $"scada-boot-{Guid.NewGuid():N}.json");
    private readonly StringWriter _output = new();

    public void Dispose()
    {
        _output.Dispose();
        File.Delete(_file);
    }

    private int Run(Services services) => StartAtBootCommand.Run(new StartupSettingFile(_file), services, _output);

    [Fact]
    public void EnabledSettingStartsTheService()
    {
        new StartupSettingFile(_file).Write(true);
        Services services = new();

        Assert.Equal(0, Run(services));
        Assert.Equal(["SCADA"], services.Started);
    }

    [Fact]
    public void DisabledSettingLeavesTheServiceStopped()
    {
        new StartupSettingFile(_file).Write(false);
        Services services = new();

        Assert.Equal(0, Run(services));
        Assert.Empty(services.Started);
    }

    [Fact]
    public void MissingSettingStartsTheService()
    {
        Services services = new();

        Assert.Equal(0, Run(services));
        Assert.Equal(["SCADA"], services.Started);
    }

    [Fact]
    public void UnreadableSettingStartsTheService()
    {
        new StartupSettingFile(_file).Write(false);
        using FileStream locked = new(_file, FileMode.Open, FileAccess.Read, FileShare.None);
        Services services = new();

        Assert.Equal(0, Run(services));
        Assert.Equal(["SCADA"], services.Started);
    }

    [Fact]
    public void FailureToStartIsReported()
    {
        Assert.Equal(1, Run(new(new InvalidOperationException("找不到服務"))));
        Assert.Contains("找不到服務", _output.ToString(), StringComparison.Ordinal);
    }
}
