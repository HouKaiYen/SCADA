using System.ServiceProcess;

namespace Scada.Tray;

internal enum TrayState { Starting, Ready, Stopped, Failed, TrialEnded }

/// <summary>Windows 服務狀態；Status 為 null 表示查不到服務。</summary>
internal sealed record ServiceSnapshot(ServiceControllerStatus? Status, int ExitCode = 0);

/// <summary>GET /api/host-status 中圖示會用到的欄位。</summary>
internal sealed record HostStatus(bool Running, IReadOnlyList<string> InternalAddresses, string? ExternalAddress, int Port,
    HostLicense License, string? Version = null);

internal sealed record HostLicense(bool IsTrial, int? TrialSeconds, int UsedPoints, int? PointLimit);

/// <summary>一次檢查的結果；ServiceRunning 決定選單提供的項目。</summary>
internal sealed record TrayReading(TrayState State, HostStatus? Host, bool ServiceRunning);

internal sealed class TrayHealth(TimeProvider clock)
{
    /// <summary>服務執行中但尚未可用，超過這段時間視為異常。</summary>
    public static readonly TimeSpan StartingPeriod = TimeSpan.FromSeconds(60);

    private DateTimeOffset? unhealthySince;

    public async Task<TrayReading> ReadAsync(ServiceSnapshot service, Func<CancellationToken, Task<bool>> probe,
        Func<CancellationToken, Task<HostStatus?>> readHost, CancellationToken cancellationToken)
    {
        if (service.Status != ServiceControllerStatus.Running)
        {
            unhealthySince = null;
            return service.Status switch
            {
                ServiceControllerStatus.StartPending or ServiceControllerStatus.ContinuePending => new(TrayState.Starting, null, true),
                ServiceControllerStatus.StopPending => new(TrayState.Stopped, null, false),
                ServiceControllerStatus.Stopped when service.ExitCode == 0 => new(TrayState.Stopped, null, false),
                _ => new(TrayState.Failed, null, false),
            };
        }

        bool healthy = await probe(cancellationToken);
        HostStatus? host = await readHost(cancellationToken);
        unhealthySince = healthy ? null : unhealthySince ?? clock.GetUtcNow();
        TrayState state = host is { Running: false } ? TrayState.TrialEnded
            : healthy ? TrayState.Ready
            : clock.GetUtcNow() - unhealthySince <= StartingPeriod ? TrayState.Starting
            : TrayState.Failed;
        return new(state, host, true);
    }
}
