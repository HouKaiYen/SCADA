using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl;

internal static class EquipmentControlModule
{
    public static void AddEquipmentControl(this IServiceCollection services)
    {
        services.AddSingleton<EquipmentControlService>();
        services.AddSingleton<IEquipmentControl>(provider => provider.GetRequiredService<EquipmentControlService>());
        services.AddHostedService(provider => provider.GetRequiredService<EquipmentControlService>());
        services.AddHostedService<EquipmentScheduleWorker>();
        services.AddScoped<ScheduleService>();
        services.AddScoped<ScheduleCatalog>();
        services.AddScoped<UpcomingSchedules>();
        services.AddScoped<ControlHistoryReader>();
        services.AddScoped<PointArmingReader>();
        services.AddScoped<InterlockService>();
        services.AddScoped<InterlockTargets>();
        services.AddScoped<InterlockPreview>();
        services.AddScoped<AutomationSwitch>();
        services.AddScoped<OperationLog.OperationLogQuery>();
        services.AddHostedService<EquipmentInterlockWorker>();
        services.AddScoped<IAuditTargetNameSource, ControlAuditTargetNames>();
        services.AddScoped<IAuditEntrySource, ControlAuditEntrySource>();
    }
}
