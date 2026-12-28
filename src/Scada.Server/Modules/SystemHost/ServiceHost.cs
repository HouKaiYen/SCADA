using Microsoft.Extensions.Hosting.WindowsServices;

namespace Scada.Server.Modules.SystemHost;

/// <summary>SCADA 在主機上的執行方式。</summary>
internal interface IServiceHost
{
    /// <summary>以 Windows 服務執行（安裝版）。</summary>
    bool Installed { get; }
}

internal sealed class WindowsServiceHost : IServiceHost
{
    public bool Installed => WindowsServiceHelpers.IsWindowsService();
}
