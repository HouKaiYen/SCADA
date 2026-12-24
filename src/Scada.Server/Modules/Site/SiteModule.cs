namespace Scada.Server.Modules.Site;

internal static class SiteModule
{
    public static void AddSite(this IServiceCollection services)
    {
        services.AddScoped<SiteConfigurationService>();
        services.AddScoped<SitePlanService>();
        services.AddScoped<PublicViewService>();
    }
}
