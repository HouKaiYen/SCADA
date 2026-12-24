namespace Scada.Server.Modules.Energy;

internal static class EnergyModule
{
    public static void AddEnergy(this IServiceCollection services)
    {
        services.AddScoped<EnergyUsageService>();
        services.AddScoped<DemandSimulationHistory>();
    }
}
