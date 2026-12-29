namespace Scada.Server.Modules.SystemHost;

/// <summary>
/// 由網頁重新啟動：伺服器正常關閉後以非零代碼結束，由 Windows 服務的異常恢復設定重新啟動，
/// 服務本身不需要啟動或停止服務的權限。
/// </summary>
internal sealed class ServerRestart(IServiceHost host, IHostApplicationLifetime application)
{
    /// <summary>要求重新啟動的帳號；沒有要求時為 null。</summary>
    public string? RequestedBy { get; private set; }

    public void Request(string actor) => RequestedBy = actor;

    public Task StopAsync()
    {
        host.ReportFailure();
        application.StopApplication();
        return Task.CompletedTask;
    }
}
