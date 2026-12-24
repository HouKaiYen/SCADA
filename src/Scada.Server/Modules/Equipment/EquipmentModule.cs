using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment;

internal static class EquipmentModule
{
    public static void AddEquipment(this IServiceCollection services)
    {
        services.AddSingleton<EquipmentEditLockService>();
        services.AddScoped<EquipmentPointStore>();
        services.AddScoped<EquipmentService>();
        services.AddScoped<EquipmentPointService>();
        services.AddScoped<IAuditTargetNameSource, EquipmentAuditTargetNames>();
    }
}
