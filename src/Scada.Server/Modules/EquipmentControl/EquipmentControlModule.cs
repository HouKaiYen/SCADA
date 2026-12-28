using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.EquipmentControl.Writing;

namespace Scada.Server.Modules.EquipmentControl;

internal static class EquipmentControlModule
{
    public static void AddEquipmentControl(this IServiceCollection services)
    {
        services.AddSingleton<ManualControlAuthorization>();
        services.AddSingleton<FeedbackConfirmation>();
        services.AddSingleton<SimulatedControlWriter>();
        services.AddSingleton<IPointControlWriter>(provider => provider.GetRequiredService<SimulatedControlWriter>());
        services.AddSingleton<IPointControlWriter, ModbusControlWriter>();
        services.AddSingleton<IPointControlWriter, BacnetControlWriter>();
        services.AddSingleton<ControlLanes>();
        services.AddSingleton<EquipmentControlService>();
        services.AddSingleton<IEquipmentControl>(provider => provider.GetRequiredService<EquipmentControlService>());
        services.AddHostedService(provider => provider.GetRequiredService<EquipmentControlService>());
        services.AddHostedService<EquipmentScheduleWorker>();
        services.AddScoped<ScheduleService>();
        services.AddScoped<ScheduleReader>();
        services.AddScoped<UpcomingScheduleReader>();
        services.AddScoped<ControlHistoryReader>();
        services.AddScoped<PointArmingReader>();
        services.AddScoped<InterlockService>();
        services.AddScoped<InterlockTargetReader>();
        services.AddScoped<InterlockPreview>();
        services.AddScoped<AutomationSwitch>();
        services.AddScoped<OperationLog.OperationLogReader>();
        services.AddScoped<Conflicts.ControlConflictReader>();
        services.AddSingleton<EquipmentInterlockWorker>();
        services.AddSingleton<IScheduledActivation>(provider => provider.GetRequiredService<EquipmentInterlockWorker>());
        services.AddHostedService(provider => provider.GetRequiredService<EquipmentInterlockWorker>());
        services.AddScoped<VirtualButtonService>();
        services.AddScoped<ControlGroupService>();
        services.AddScoped<IAuditTargetNameSource, ControlAuditTargetNames>();
        services.AddScoped<IAuditEntrySource, ControlAuditEntrySource>();
    }
}
