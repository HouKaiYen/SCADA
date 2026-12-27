using Scada.Server.Modules.Screens.Diagnostics;
using Scada.Server.Modules.Screens.Overview;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Screens.Resolvers;

namespace Scada.Server.Modules.Screens;

internal static class ScreensModule
{
    public static void AddScreens(this IServiceCollection services)
    {
        services.AddSingleton<ScreenContentInterceptor>();
        services.AddScoped<PageContentReader>();
        services.AddScoped<ScreenSnapshotService>();
        services.AddScoped<IScreenPoints, ScreenPointService>();
        services.AddScoped<OverviewService>();
        services.AddScoped<IScreenResolver, PageScreenResolver>();
        services.AddScoped<IScreenResolver, SubsystemScreenResolver>();
        services.AddScoped<IScreenResolver, OverviewScreenResolver>();
        services.AddScoped<IScreenResolver, DiagnosticScreenResolver>();
        services.AddScoped<IScreenResolver, MeterScreenResolver>();
        services.AddHostedService<OverviewWorker>();
        services.AddHostedService<DiagnosticWorker>();
    }
}
