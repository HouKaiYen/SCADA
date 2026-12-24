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
    public string? ColorTempMode { get; set; }
    public Guid? ColorTempPointId { get; set; }
    public double? ColorTempMin { get; set; }
    public double? ColorTempMax { get; set; }
    public double? ColorTempKelvinMin { get; set; }
    public double? ColorTempKelvinMax { get; set; }
}

/// <summary>按鍵調光的一個檔位。</summary>
internal sealed record DimmerStep(Guid EquipmentId, int StepOrder, string Name, double Value);

/// <summary>按鍵色溫的一個檔位：寫入值與對應的色溫（K）。</summary>
internal sealed record ColorTempStep(Guid EquipmentId, int StepOrder, string Name, double Value, double Kelvin);
