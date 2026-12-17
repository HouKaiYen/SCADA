namespace Scada.Server.Modules.Equipment;

/// <summary>點位警報設定；條件 on／off／code 不需門檻，above／below 需門檻。</summary>
internal sealed record PointAlarm(Guid PointId, bool Enabled, string Condition, decimal? Threshold, string Text, short Level,
    bool ArmingSwitch = false);
