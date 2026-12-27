using Scada.Server.Modules.Licensing;


namespace Scada.Server.Modules.Points;

internal static class PointsModule
{
    public static void AddPoints(this IServiceCollection services)
    {
        services.AddSingleton<CurrentReadings>();
        services.AddScoped<IPointUsage, PointUsage>();
        services.AddScoped<PointDecodingService>();
        services.AddScoped<PointReadingsService>();
    }
}
