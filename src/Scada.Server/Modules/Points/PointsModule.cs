using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

internal static class PointsModule
{
    public static void AddPoints(this IServiceCollection services)
    {
        services.AddScoped<IAuditTargetNameSource, PointAuditTargetNames>();
        services.AddSingleton<CurrentReadings>();
        services.AddScoped<PointDecodingService>();
        services.AddScoped<PointReadingsService>();
    }
}
