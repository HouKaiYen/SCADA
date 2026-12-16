namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicPage
{
    public required string Slug { get; init; }
    public required string Title { get; set; }
    public int Version { get; set; }
    public required string Layout { get; set; }
    public required string MediaType { get; set; }
    public required byte[] Background { get; set; }
}
