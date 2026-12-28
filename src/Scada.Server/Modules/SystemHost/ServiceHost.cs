using System.ServiceProcess;
using Microsoft.Extensions.Hosting.WindowsServices;

namespace Scada.Server.Modules.SystemHost;

/// <summary>SCADA 在主機上的執行方式。</summary>
internal interface IServiceHost
{
    /// <summary>以 Windows 服務執行（安裝版）。</summary>
    bool Installed { get; }

    /// <summary>讓這次結束回報非零代碼。</summary>
    void ReportFailure();
}

internal sealed class WindowsServiceHost(IHostLifetime lifetime) : IServiceHost
{
    public bool Installed => WindowsServiceHelpers.IsWindowsService();

    public void ReportFailure()
    {
        Environment.ExitCode = 1;
        // 服務回報的代碼與程序的結束代碼分開，不設定時服務管理員視為正常停止，不會重新啟動
        if (OperatingSystem.IsWindows() && lifetime is ServiceBase service)
        {
            service.ExitCode = 1;
        }
    }
}
