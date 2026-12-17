namespace Scada.Server.Modules.Equipment;

internal static class EquipmentModule
{
    public static void AddEquipment(this IServiceCollection services)
    {
        services.AddScoped<EquipmentPointStore>();
        services.AddScoped<EquipmentService>();
        services.AddScoped<EquipmentPointService>();
    }
}
