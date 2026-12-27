using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Tests.Alarms;

/// <summary>不推送到任何畫面。</summary>
internal sealed class NoRealtimeUpdates : IRealtimeUpdates
{
    public Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples) => Task.CompletedTask;
    public Task AlarmsChangedAsync() => Task.CompletedTask;
    public Task AlarmsAcknowledgedAsync() => Task.CompletedTask;
    public void DisconnectVisitors() { }
    public Task AlarmReactionsChangedAsync() => Task.CompletedTask;
    public Task AlarmGroupsChangedAsync() => Task.CompletedTask;
    public Task AlarmEventsAsync(IReadOnlyList<AlarmPush> events) => Task.CompletedTask;
}
