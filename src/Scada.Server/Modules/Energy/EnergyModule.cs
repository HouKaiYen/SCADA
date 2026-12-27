using Scada.Server.Modules.Screens.Resolvers;
using Scada.Server.Modules.Energy.DemandShedding;
using Scada.Server.Modules.Energy.Meters;
using Scada.Server.Modules.Energy.Tariffs;
using Scada.Server.Modules.Energy.Usage;
using Scada.Server.Modules.Energy.VirtualMeters;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy;

internal static class EnergyModule
{
    public static void AddEnergy(this IServiceCollection services)
    {
        services.AddScoped<MeterService>();
        services.AddScoped<VirtualMeterService>();
        services.AddScoped<TariffBilling>();
        services.AddScoped<MeterSettingsService>();
        services.AddScoped<TariffRateService>();
        services.AddScoped<MeterComparisonService>();
        services.AddScoped<MeterSampleStore>();
        services.AddScoped<MeterHistoryService>();
        services.AddScoped<MeterUsageService>();
        services.AddScoped<MeterReportService>();
        services.AddScoped<IScreenResolver, MeterScreenResolver>();
        services.AddScoped<IAuditTargetNameSource, EnergyAuditTargetNames>();
        services.AddScoped<DemandSettingsReader>();
        services.AddScoped<IEquipmentDeletionGuard, DemandSourceGuard>();
        services.AddScoped<DemandSettingsValidator>();
        services.AddScoped<DemandSheddingSettingsService>();
        services.AddScoped<DemandMeter>();
        services.AddScoped<ILoadSwitches, EquipmentLoadSwitches>();
        services.AddScoped<DemandSheddingExecution>();
        services.AddScoped<DemandSheddingState>();
        services.AddHostedService<DemandSheddingWorker>();
    }
}
