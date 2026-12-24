using Microsoft.AspNetCore.SignalR;

namespace Scada.Server.Modules.Realtime;

internal static class RealtimeModule
{
    public static void AddRealtime(this IServiceCollection services)
    {
        services.AddSingleton<RealtimeSubscriptions>();
        services.AddSingleton<VisitorConnections>();
        services.AddSingleton<SessionHubFilter>();
        services.Configure<HubOptions>(options => options.AddFilter<SessionHubFilter>());
        services.AddSingleton<IRealtimeUpdates, RealtimeUpdates>();
        services.AddHostedService<OverviewWorker>();
        services.AddHostedService<DiagnosticWorker>();
    }
}
