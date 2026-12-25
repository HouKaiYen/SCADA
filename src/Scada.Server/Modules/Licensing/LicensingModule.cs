namespace Scada.Server.Modules.Licensing;

internal static class LicensingModule
{
    public static void AddLicensing(this IServiceCollection services)
    {
        services.AddSingleton<IHostIdentity, HostIdentity>();
        services.AddSingleton<OfflineLicense>();
        services.AddScoped<PostgresLicenseStore>();
        services.AddScoped<LicensingService>();
    }
}
