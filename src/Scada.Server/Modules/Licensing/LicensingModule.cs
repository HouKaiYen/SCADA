using Scada.Server.Modules.Licensing.Tracking;
using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.UsbDrives;

namespace Scada.Server.Modules.Licensing;

internal static class LicensingModule
{
    public static void AddLicensing(this IServiceCollection services, IConfiguration configuration)
    {
        AddDrives(services, configuration);
        services.AddSingleton<LicenseVerifier>();
        services.AddScoped<PostgresLicenseStore>();
        services.AddScoped<PointQuota>();
        services.AddSingleton<LicenseWorker>();
        services.AddSingleton<IRunPermit>(provider => provider.GetRequiredService<LicenseWorker>());
        services.AddHostedService(provider => provider.GetRequiredService<LicenseWorker>());
    }

    private static void AddDrives(IServiceCollection services, IConfiguration configuration)
    {
#if DEBUG
        if (configuration["Licensing:TestDrives"] is { Length: > 0 } folder)
        {
            services.AddSingleton<IUsbDrives>(new FolderUsbDrives(folder));
            return;
        }
#else
        _ = configuration;
#endif
        if (!OperatingSystem.IsWindows())
        {
            throw new PlatformNotSupportedException("SCADA 授權只支援 Windows");
        }

        services.AddSingleton<IUsbDrives, WindowsUsbDrives>();
    }
}
