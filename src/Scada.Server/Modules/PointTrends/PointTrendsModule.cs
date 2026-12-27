
namespace Scada.Server.Modules.PointTrends;

internal static class PointTrendsModule
{
    public static void AddPointTrends(this IServiceCollection services)
    {
        services.AddScoped<RecordedPoints>();
        services.AddScoped<PointRecordingStore>();
        services.AddScoped<PointHourStore>();
        services.AddScoped<PointTrendService>();
        services.AddHostedService<PointTrendWorker>();
    }
}
