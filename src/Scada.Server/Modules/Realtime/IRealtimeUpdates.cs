using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Realtime;

internal interface IRealtimeUpdates
{
    Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples);
    Task AlarmsChangedAsync();

    /// <summary>一次確認多則警報後通知所有連線重新讀取；不帶內容，也不逐則推送。</summary>
    Task AlarmsAcknowledgedAsync();

    /// <summary>免登入查看的範圍改變：中斷全部訪客連線，重新連線時依新設定判斷。</summary>
    void DisconnectVisitors();

    /// <summary>通知所有連線重新讀取警報反應；不帶內容。</summary>
    Task AlarmReactionsChangedAsync();

    Task AlarmGroupsChangedAsync();

    /// <summary>逐一推送給可查看該警報所在頁面的連線，與訂閱的畫面無關。</summary>
    Task AlarmEventsAsync(IReadOnlyList<AlarmPush> events);
}
