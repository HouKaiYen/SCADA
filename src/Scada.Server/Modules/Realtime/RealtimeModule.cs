namespace Scada.Server.Modules.Realtime;

internal static class RealtimeModule
{
    public static void AddRealtime(this IServiceCollection services)
    {
        services.AddSingleton<RealtimeSubscriptions>();
        services.AddSingleton<IRealtimeUpdates, RealtimeUpdates>();
        services.AddHostedService<OverviewWorker>();
        services.AddHostedService<DiagnosticWorker>();
    }
}
