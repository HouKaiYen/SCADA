using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics.Layouts;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Graphics;

internal static class GraphicsModule
{
    public static void AddGraphics(this IServiceCollection services)
    {
        services.AddScoped<SubsystemGraphicsService>();
        services.AddScoped<PointBoardService>();
        services.AddScoped<IEquipmentMarkers, EquipmentMarkers>();
        services.AddScoped<IPointBoardContents, PointBoardContents>();
        services.AddScoped<ISiteLayoutSource, GraphicSiteLayouts>();
    }
}
