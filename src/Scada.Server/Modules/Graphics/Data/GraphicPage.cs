namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPage
{
    public required string Slug { get; init; }
    public required string Title { get; set; }
    public int Version { get; set; }
    public required string Layout { get; set; }

    /// <summary>自帶背景的舊圖控才有；子系統頁面的平面圖取自案場配置。</summary>
    public string? MediaType { get; set; }
    public byte[]? Background { get; set; }
}
