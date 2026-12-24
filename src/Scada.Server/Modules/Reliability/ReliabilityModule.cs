namespace Scada.Server.Modules.Reliability;

internal static class ReliabilityModule
{
    public static void AddReliability(this IServiceCollection services)
    {
        services.AddScoped<ReliabilityService>();
        services.AddScoped<ReliabilityEquipmentService>();
    }
}
