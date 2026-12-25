using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Cameras;

internal static class CamerasModule
{
    public static void AddCameras(this IServiceCollection services)
    {
        services.AddSingleton<CameraSecrets>();
        services.AddScoped<CameraService>();
        services.AddScoped<ElevatorCameraService>();
        services.AddScoped<IAuditTargetNameSource, CameraAuditTargetNames>();
        services.AddCameraStream();
    }
}
