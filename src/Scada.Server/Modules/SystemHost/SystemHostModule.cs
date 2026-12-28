namespace Scada.Server.Modules.SystemHost;

internal static class SystemHostModule
{
    public static void AddSystemHost(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(StartupSettingFile.From(configuration));
        services.AddSingleton<IServiceHost, WindowsServiceHost>();
        services.AddSingleton<ServerRestart>();
        // 須在資料庫遷移之後啟動
        services.AddHostedService<ServerLifecycle>();
        services.AddAuthorizationBuilder().AddPolicy(HostController.StatusPolicy, policy => policy.RequireAssertion(
            context => context.Resource is HttpContext http && HostController.CanReadStatus(http)));
    }
}
