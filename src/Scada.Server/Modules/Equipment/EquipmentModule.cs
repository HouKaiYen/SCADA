using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;
using Scada.Server.Modules.Equipment.PointSettings;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

internal static class EquipmentModule
{
    public static void AddEquipment(this IServiceCollection services)
    {
        services.AddScoped<IEquipmentScope, EquipmentAccessScope>();
        services.AddScoped<EquipmentPointStore>();
        services.AddScoped<EquipmentContentReader>();
        services.AddScoped<Alarms.Detection.IPointAlarmRules, PointAlarmRules>();
        services.AddScoped<EquipmentPlacementService>();
        services.AddScoped<EquipmentReader>();
        services.AddScoped<EquipmentValidator>();
        services.AddScoped<EquipmentService>();
        services.AddScoped<EquipmentPointReader>();
        services.AddScoped<EquipmentPointValidator>();
        services.AddScoped<EquipmentPointService>();
        services.AddScoped<IAuditTargetNameSource, EquipmentAuditTargetNames>();
        services.AddScoped<IAuditTargetNameSource, PointAuditTargetNames>();
        services.AddScoped<ISiteEquipmentSource, EquipmentSiteSource>();
    }
}
