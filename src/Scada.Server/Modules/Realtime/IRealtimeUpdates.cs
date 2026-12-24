using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Realtime;

internal interface IRealtimeUpdates
{
    Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples);
    Task AlarmsChangedAsync();

    /// <summary>逐一推送給可查看該警報所在頁面的連線，與訂閱的畫面無關。</summary>
    Task AlarmEventsAsync(IReadOnlyList<AlarmPush> events);
}
