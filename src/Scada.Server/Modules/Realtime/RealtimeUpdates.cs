using Microsoft.AspNetCore.SignalR;

namespace Scada.Server.Modules.Realtime;

internal sealed class RealtimeUpdates(IHubContext<RealtimeHub> hub, ILogger<RealtimeUpdates> logger)
    : IRealtimeUpdates
{
    public Task PointSamplesChangedAsync() => NotifyAsync("PointSamplesChanged");
    public Task AlarmsChangedAsync() => NotifyAsync("AlarmsChanged");

    private async Task NotifyAsync(string notification)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            await hub.Clients.All.SendAsync(notification, timeout.Token);
        }
        catch (Exception error)
        {
            logger.LogWarning(error, "Could not send a realtime SCADA update.");
        }
    }
}
