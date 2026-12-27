using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Graphics;

internal static class GraphicsModule
{
    public static void AddGraphics(this IServiceCollection services)
    {
        services.AddScoped<SubsystemGraphicsService>();
        services.AddScoped<PointBoardService>();
        services.AddScoped<IEquipmentMarkers, EquipmentMarkers>();
        services.AddScoped<IPointBoardContents, PointBoardContents>();
    }
}
