using Scada.Server.Modules.Energy.DemandShedding;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.Arming;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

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
        services.AddScoped<ILoadSwitches, EquipmentLoadSwitches>();
        services.AddScoped<InterlockService>();
        services.AddScoped<InterlockTargets>();
        services.AddScoped<InterlockPreview>();
        services.AddScoped<AutomationSwitch>();
        services.AddScoped<OperationLog.OperationLogQuery>();
        services.AddScoped<Conflicts.ControlConflictQuery>();
        services.AddSingleton<EquipmentInterlockWorker>();
        services.AddSingleton<IScheduledActivation>(provider => provider.GetRequiredService<EquipmentInterlockWorker>());
        services.AddHostedService(provider => provider.GetRequiredService<EquipmentInterlockWorker>());
        services.AddScoped<VirtualButtonService>();
        services.AddScoped<VirtualButtonPresses>();
        services.AddScoped<ControlGroupService>();
        services.AddScoped<IAuditTargetNameSource, ControlAuditTargetNames>();
        services.AddScoped<IAuditEntrySource, ControlAuditEntrySource>();
    }
}
