namespace Scada.Server.Modules.Reliability;

/// <summary>讀值刪除前保存的可靠度累計：某一版設定從生效到 Through 的時數。</summary>
internal sealed class ReliabilityCarryover
{
    public required Guid EquipmentId { get; init; }
    public required DateTime EffectiveAt { get; init; }
    public required DateTime Through { get; set; }
    public required TimeSpan Operating { get; set; }
    public required TimeSpan Overload { get; set; }
    public required TimeSpan Offline { get; set; }
}
