using Scada.Server.Modules.Alarms.AlarmGroups;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms.Reactions;
using Scada.Server.Modules.Energy.DemandShedding;
using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Modules.Alarms;

internal static class AlarmsModule
{
    public static void AddAlarms(this IServiceCollection services)
    {
        services.AddHostedService<AlarmWorker>();
        services.AddScoped<AlarmEntryReader>();
        services.AddScoped<AlarmService>();
        services.AddScoped<AlarmCountReader>();
        services.AddScoped<AlarmSummaryReader>();
        services.AddScoped<AlarmAcknowledgementService>();
        services.AddScoped<AlarmReactionService>();
        services.AddScoped<AlarmGroupService>();
        services.AddScoped<AlarmRuleRemoval>();
        services.AddScoped<IAutomationAlarms, AutomationAlarms>();
        services.AddScoped<IStageAlarms, DemandStageAlarms>();
    }
}
