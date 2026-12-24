namespace Scada.Server.Modules.Alarms;

internal static class AlarmsModule
{
    public static void AddAlarms(this IServiceCollection services)
    {
        services.AddHostedService<AlarmWorker>();
        services.AddScoped<AlarmService>();
    }
}
