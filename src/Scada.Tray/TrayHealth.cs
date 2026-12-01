using System.ServiceProcess;

namespace Scada.Tray;

internal enum TrayStatus { Starting, Ready, Unavailable }

internal static class TrayHealth
{
    public static async Task<TrayStatus> ReadAsync(ServiceControllerStatus? service, Func<CancellationToken, Task<bool>> probe,
        CancellationToken cancellationToken) => service switch
        {
            ServiceControllerStatus.StartPending or ServiceControllerStatus.ContinuePending => TrayStatus.Starting,
            ServiceControllerStatus.Running when await probe(cancellationToken) => TrayStatus.Ready,
            _ => TrayStatus.Unavailable,
        };
}
