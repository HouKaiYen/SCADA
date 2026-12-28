namespace Scada.Server.Modules.HistoryRetention;

internal static class HistoryRetentionModule
{
    public static void AddHistoryRetention(this IServiceCollection services)
    {
        services.AddScoped<HistoryRetentionService>();
        services.AddScoped<ExpiredSampleRemover>();
        services.AddSingleton<HistoryRetentionWorker>();
        services.AddHostedService(provider => provider.GetRequiredService<HistoryRetentionWorker>());
    }
}
