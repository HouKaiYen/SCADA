using Scada.Server.Modules.Alarms.AlarmGroups;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms.Reactions;

using Scada.Server.Modules.Alarms.PointRules;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Realtime;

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
        services.AddScoped<IAlarmAudience, AlarmAudience>();
        services.AddScoped<AlarmReactionService>();
        services.AddScoped<AlarmGroupService>();
        services.AddScoped<AlarmRuleRemoval>();
        services.AddScoped<PointAlarms>();
        services.AddScoped<IPointAlarms, PointAlarms>();
        services.AddScoped<AlarmOccurrences>();
        services.AddScoped<IAutomationAlarms, AutomationAlarms>();
        services.AddScoped<IStageAlarms, DemandStageAlarms>();
    }
}
