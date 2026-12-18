namespace Scada.Server.Modules.Graphics;

/// <summary>子系統的圖控設定：標記大小與是否顯示設備名稱，套用到該子系統所有頁面。</summary>
internal sealed class GraphicSettings
{
    public required string SubsystemId { get; init; }
    public int MarkerSize { get; set; }
    public bool ShowLabels { get; set; }
    public int Revision { get; set; }
}
