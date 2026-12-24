namespace Scada.Server.Modules.Alarms;

/// <summary>警報規則；由點位警報自動產生時記錄來源點位與代碼，手動與群組規則兩者皆為空。圖示未選擇時為空，由畫面依分類推定。</summary>
internal sealed record AlarmRule(Guid Id, string Name, string Category, int Priority, string? PagePath,
    Guid? OriginPointId = null, long? OriginCode = null, string? Icon = null);
