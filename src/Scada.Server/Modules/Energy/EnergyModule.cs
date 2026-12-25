using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy;

internal static class EnergyModule
{
    public static void AddEnergy(this IServiceCollection services)
    {
        services.AddScoped<EnergyUsageService>();
        services.AddScoped<MeterService>();
        services.AddScoped<VirtualMeterService>();
        services.AddScoped<TariffBilling>();
        services.AddScoped<MeterSettingsService>();
        services.AddScoped<MeterComparisonService>();
        services.AddScoped<MeterSampleStore>();
        services.AddScoped<MeterHistoryService>();
        services.AddScoped<MeterUsageService>();
        services.AddScoped<IAuditTargetNameSource, EnergyAuditTargetNames>();
        services.AddScoped<DemandSimulationHistory>();
        services.AddScoped<DemandSheddingSettingsService>();
    }
}
