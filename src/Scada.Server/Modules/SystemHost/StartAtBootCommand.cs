using System.ComponentModel;
using System.ServiceProcess;

namespace Scada.Server.Modules.SystemHost;

/// <summary>啟動主機上的 Windows 服務。</summary>
internal interface IServiceControl
{
    /// <summary>服務已在執行時不做任何事。</summary>
    void Start(string serviceName);
}

internal sealed class WindowsServiceControl : IServiceControl
{
    public void Start(string serviceName)
    {
        if (!OperatingSystem.IsWindows())
        {
            throw new PlatformNotSupportedException("只支援 Windows 服務");
        }

        using ServiceController service = new(serviceName);
        if (service.Status == ServiceControllerStatus.Stopped)
        {
            service.Start();
        }
    }
}

/// <summary>
/// <c>Scada.Server.exe setup start-at-boot</c>：安裝版的開機工作以此決定是否啟動服務。
/// 在建立網站與讀取資料庫設定之前執行。
/// </summary>
internal static class StartAtBootCommand
{
    public static int Run()
    {
        IConfiguration configuration = new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.json", optional: true)
            .AddEnvironmentVariables()
            .Build();
        return Run(StartupSettingFile.From(configuration), new WindowsServiceControl(), Console.Out);
    }

    public static int Run(StartupSettingFile setting, IServiceControl services, TextWriter output)
    {
        if (!setting.Read())
        {
            output.WriteLine("開機自動啟動已關閉，不啟動 SCADA。");
            return 0;
        }

        try
        {
            services.Start("SCADA");
            return 0;
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception or PlatformNotSupportedException)
        {
            output.WriteLine($"無法啟動 SCADA 服務：{error.Message}");
            return 1;
        }
    }
}
