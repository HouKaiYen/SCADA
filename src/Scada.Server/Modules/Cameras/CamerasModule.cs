using Scada.Server.Modules.Cameras.ElevatorCameras;
using Scada.Server.Modules.Cameras.Streaming;
using System.Net.Http.Headers;
using System.Text;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Cameras;

internal static class CamerasModule
{
    private const string RelayUser = "scada-relay";

    public static void AddCameras(this IServiceCollection services)
    {
        services.AddSingleton<CameraVideoOptions>();
        services.AddSingleton<CameraSecrets>();
        services.AddSingleton<CameraRelaySignal>();
        services.AddSingleton<CameraPreviews>();
        services.AddSingleton<MediaRelay>();
        services.AddSingleton<CameraPlayback>();
        services.AddSingleton<CameraReachability>();
        services.AddScoped<CameraSourceReader>();
        services.AddScoped<CameraPreviewService>();
        services.AddScoped<CameraService>();
        services.AddScoped<ElevatorCameraService>();
        services.AddScoped<ISiteLayoutSource, CameraSiteLayouts>();
        services.AddScoped<IAuditTargetNameSource, CameraAuditTargetNames>();
        services.AddHostedService<CameraRelayWorker>();
        services.AddHostedService<CameraReachabilityWorker>();
        services.AddAuthorizationBuilder().AddPolicy(CameraPlayback.AliasPolicy,
            policy => policy.RequireRole(AccountsModule.Engineer, AccountsModule.Administrator, "operator"));
        services.AddRelayClient(CameraPlayback.Client, options => options.PlaybackAddress, Timeout.InfiniteTimeSpan);
        services.AddRelayClient(MediaRelay.Client, options => options.ControlAddress, TimeSpan.FromSeconds(5));
    }

    /// <summary>連到本機轉發程式的用戶端；不經代理、不跟隨轉址。</summary>
    private static void AddRelayClient(this IServiceCollection services, string name,
        Func<CameraVideoOptions, Uri> address, TimeSpan timeout)
    {
        services.AddHttpClient(name, (provider, client) =>
        {
            CameraVideoOptions options = provider.GetRequiredService<CameraVideoOptions>();
            client.BaseAddress = address(options);
            client.Timeout = timeout;
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes($"{RelayUser}:{options.RelayPassword}")));
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false
        });
    }
}
