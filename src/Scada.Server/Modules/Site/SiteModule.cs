using Scada.Server.Modules.Site.Configuration;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Site.Plans;
using Scada.Server.Modules.Site.PublicViewing;

namespace Scada.Server.Modules.Site;

internal static class SiteModule
{
    public static void AddSite(this IServiceCollection services)
    {
        services.AddScoped<ISiteViewingScope, SiteAccessScope>();
        services.AddScoped<SiteConfigurationService>();
        services.AddScoped<SiteConfigurationReader>();
        services.AddScoped<SiteChangeImpactReader>();
        services.AddScoped<SiteConfigurationStore>();
        services.AddScoped<SitePlanService>();
        services.AddScoped<PublicViewService>();
    }
}
