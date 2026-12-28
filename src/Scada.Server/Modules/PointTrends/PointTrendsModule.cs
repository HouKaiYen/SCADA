
namespace Scada.Server.Modules.PointTrends;

internal static class PointTrendsModule
{
    public static void AddPointTrends(this IServiceCollection services)
    {
        services.AddScoped<RecordedPointReader>();
        services.AddScoped<PointRecordingStore>();
        services.AddScoped<PointHourStore>();
        services.AddScoped<PointTrendReader>();
        services.AddHostedService<PointTrendWorker>();
    }
}
