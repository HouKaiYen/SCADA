namespace Scada.Server.Modules.Alarms;

/// <summary>警報來源：條件 equals 比對 ActiveValue，above／below 比對 Threshold。</summary>
internal sealed record AlarmSource(Guid RuleId, Guid PointId, double ActiveValue, string Condition = "equals",
    double? Threshold = null, bool HasArming = false);
