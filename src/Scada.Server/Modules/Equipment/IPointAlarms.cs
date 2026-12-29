namespace Scada.Server.Modules.Equipment;

/// <summary>
/// 點位儲存或移除時警報規則的配合動作（由警報模組實作）。都在呼叫端的資料庫內容與交易中執行，
/// 交易提交後呼叫 <see cref="PublishAsync"/> 通知畫面。
/// </summary>
internal interface IPointAlarms
{
    /// <summary>讓這些點位的警報規則與來源符合設定；settings 只含這台設備有警報設定的點位。</summary>
    Task SyncAsync(EquipmentItem item, string? pageName, Guid[] pointIds, IEnumerable<PointAlarmSettings> settings,
        CancellationToken token);

    /// <summary>點位被刪除前移除它的警報來源、群組成員與它產生的規則。</summary>
    Task DetachAsync(Guid[] pointIds, CancellationToken token);

    Task PublishAsync();
}

/// <summary>一個點位的警報設定。</summary>
internal sealed record PointAlarmSettings(Guid PointId, bool Enabled, string Condition, decimal? Threshold, string Text,
    short Level, bool HasArming, PointAlarmState[] States);

/// <summary>多狀態點位的一個代碼；Level 有值才產生警報。</summary>
internal sealed record PointAlarmState(long Code, string Text, short? Level);
