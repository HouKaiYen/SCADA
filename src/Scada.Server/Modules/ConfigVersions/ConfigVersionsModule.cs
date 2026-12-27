using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions;

internal static class ConfigVersionsModule
{
    public static void AddConfigVersions(this IServiceCollection services)
    {
        services.AddScoped<ConfigSnapshot>();
        services.AddScoped<ProjectFile>();
        services.AddSingleton<ProjectPasswords>();
        services.AddScoped<ConfigVersionService>();
        services.AddScoped<ProjectImportService>();
        services.AddScoped<ISitePlanUsage, VersionPlanUsage>();
        services.AddScoped<IAuditTargetNameSource, ConfigVersionAuditTargetNames>();
    }
}
