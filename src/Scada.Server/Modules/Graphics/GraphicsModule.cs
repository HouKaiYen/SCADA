namespace Scada.Server.Modules.Graphics;

internal static class GraphicsModule
{
    public static void AddGraphics(this IServiceCollection services)
    {
        services.AddScoped<GraphicsService>();
        services.AddScoped<SubsystemGraphicsService>();
        services.AddCameraStream();
    }
}
