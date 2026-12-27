using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Communication.Modbus;

internal static class ModbusModule
{
    public static void AddModbus(this IServiceCollection services)
    {
        services.AddSingleton<ModbusDriver>();
        services.AddScoped<ModbusReadingsService>();
        services.AddScoped<IModuleReadings>(provider => provider.GetRequiredService<ModbusReadingsService>());
        services.AddScoped<ModbusAddressService>();
        services.AddScoped<ModbusConfigurationService>();
        services.AddScoped<IAuditTargetNameSource, ModbusAuditTargetNames>();
    }
}
