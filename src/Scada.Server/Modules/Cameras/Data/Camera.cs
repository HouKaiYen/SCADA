using Scada.Server.Modules.Cameras.Streaming;

namespace Scada.Server.Modules.Cameras;

/// <summary>監視頁面上的一台攝影機。</summary>
internal sealed class Camera
{
    public Guid Id { get; init; }
    public Guid PageId { get; set; }

    /// <summary>頁面內的編號，顯示為 CAM-01。</summary>
    public int Number { get; set; }
    public required string Name { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public double Bearing { get; set; }
    public double FieldOfView { get; set; }
    public VideoSource Source { get; init; } = new();
    public int Revision { get; set; }
}
