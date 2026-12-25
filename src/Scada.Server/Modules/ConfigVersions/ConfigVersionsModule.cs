namespace Scada.Server.Modules.ConfigVersions;

internal static class ConfigVersionsModule
{
    public static void AddConfigVersions(this IServiceCollection services)
    {
        services.AddScoped<ConfigSnapshot>();
        services.AddScoped<ProjectFile>();
        services.AddScoped<ConfigVersionService>();
    }
}
