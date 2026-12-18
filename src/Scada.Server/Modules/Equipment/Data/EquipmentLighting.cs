namespace Scada.Server.Modules.Equipment;

/// <summary>照明設備的功能格綁定；沒有資料列代表沒有設定。狀態顯示沿用設備的運轉狀態點位，不在此重複。</summary>
internal sealed class EquipmentLighting
{
    public Guid EquipmentId { get; init; }
    public Guid? SwitchPointId { get; set; }
    public string? DimmerMode { get; set; }
    public Guid? DimmerPointId { get; set; }
    public double? DimmerMin { get; set; }
    public double? DimmerMax { get; set; }
}

/// <summary>按鍵調光的一個檔位。</summary>
internal sealed record DimmerStep(Guid EquipmentId, int StepOrder, string Name, double Value);
