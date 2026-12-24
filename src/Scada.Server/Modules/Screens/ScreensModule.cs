namespace Scada.Server.Modules.Screens;

internal static class ScreensModule
{
    public static void AddScreens(this IServiceCollection services)
    {
        services.AddSingleton<ScreenPointCache>();
        services.AddSingleton<ScreenContentInterceptor>();
        services.AddScoped<ScreenSnapshotService>();
        services.AddScoped<ScreenPointService>();
        services.AddScoped<IScreenResolver, PageScreenResolver>();
        services.AddScoped<IScreenResolver, GraphicPageScreenResolver>();
    }
}
