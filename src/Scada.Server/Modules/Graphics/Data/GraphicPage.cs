namespace Scada.Server.Modules.Graphics;

/// <summary>一個子系統頁面的圖控版面；標記位置另存兩張表，版面內容只含燈具。</summary>
internal sealed class GraphicPage
{
    public required string SubsystemId { get; init; }
    public Guid PageId { get; init; }
    public int Version { get; set; }
    public required string Layout { get; set; }
}
