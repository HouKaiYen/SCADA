namespace Scada.Server.Modules.Alarms;

/// <summary>警報來源：條件 equals 比對 ActiveValue，above／below 比對 Threshold。</summary>
internal sealed record AlarmSource(Guid RuleId, Guid PointId, double ActiveValue, string Condition = "equals",
    double? Threshold = null, bool HasArming = false)
{
    /// <summary>來源建立（或隨點位設定重建）的時間，由資料庫填入。</summary>
    public DateTime ChangedAt { get; init; }
}
