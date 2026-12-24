namespace Scada.Server.Modules.Graphics;

internal static class GraphicsModule
{
    public static void AddGraphics(this IServiceCollection services)
    {
        services.AddScoped<SubsystemGraphicsService>();
        services.AddScoped<PointBoardService>();
        services.AddCameraStream();
    }
}
