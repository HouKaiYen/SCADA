namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位的顯示、控制與歷史設定；點位本身是 scada_points 的計算點位。</summary>
internal sealed class EquipmentPoint
{
    public Guid PointId { get; init; }
    public Guid EquipmentId { get; set; }
    public int DisplayOrder { get; set; }
    public string? Icon { get; set; }
    public string OffText { get; set; } = "";
    public string OnText { get; set; } = "";
    public string Unit { get; set; } = "";
    public bool Writable { get; set; }
    public bool Pulse { get; set; }
    public Guid? FeedbackPointId { get; set; }
    public int? FeedbackTimeoutMs { get; set; }
    public short CodeRadix { get; set; } = 10;
    public int? HistoryPeriodSec { get; set; }
    public double? HistoryChangeBy { get; set; }
}
