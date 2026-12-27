using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Communication.Bacnet;

internal static class BacnetModule
{
    public static void AddBacnet(this IServiceCollection services)
    {
        services.AddSingleton<BacnetDriver>();
        services.AddScoped<BacnetReadingsService>();
        services.AddScoped<IModuleReadings>(provider => provider.GetRequiredService<BacnetReadingsService>());
        services.AddScoped<BacnetConfigurationService>();
        services.AddScoped<BacnetObjectService>();
        services.AddScoped<IAuditTargetNameSource, BacnetAuditTargetNames>();
    }
}
