using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

internal static class EquipmentModule
{
    public static void AddEquipment(this IServiceCollection services)
    {
        services.AddScoped<EquipmentPointStore>();
        services.AddScoped<EquipmentContentReader>();
        services.AddScoped<Alarms.IPointAlarmRules, PointAlarmRules>();
        services.AddScoped<EquipmentPlacementService>();
        services.AddScoped<EquipmentService>();
        services.AddScoped<EquipmentPointService>();
        services.AddScoped<IAuditTargetNameSource, EquipmentAuditTargetNames>();
        services.AddScoped<ISiteEquipmentSource, EquipmentSiteSource>();
    }
}
