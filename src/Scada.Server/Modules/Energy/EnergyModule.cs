using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Screens;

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
        services.AddScoped<TariffRateService>();
        services.AddScoped<MeterComparisonService>();
        services.AddScoped<MeterSampleStore>();
        services.AddScoped<MeterHistoryService>();
        services.AddScoped<MeterUsageService>();
        services.AddScoped<IScreenResolver, MeterScreenResolver>();
        services.AddScoped<IAuditTargetNameSource, EnergyAuditTargetNames>();
        services.AddScoped<DemandSimulationHistory>();
        services.AddScoped<DemandSheddingSettingsService>();
        services.AddScoped<DemandMeter>();
        services.AddScoped<DemandSheddingExecution>();
        services.AddScoped<DemandSheddingState>();
        services.AddHostedService<DemandSheddingWorker>();
    }
}
