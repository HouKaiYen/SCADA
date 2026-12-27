namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>依目前的點位警報設定與群組成員重建警報規則與來源（由設備模組實作）。</summary>
internal interface IPointAlarmRules
{
    /// <summary>在呼叫端的交易內執行。</summary>
    Task SyncAsync(Guid[] pointIds, CancellationToken token);
}
