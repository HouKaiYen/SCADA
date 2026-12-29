using Scada.Server.Modules.Cameras.Streaming;

namespace Scada.Server.Modules.Cameras;

/// <summary>一台電梯的車廂監視器。</summary>
internal sealed class ElevatorCamera
{
    public Guid EquipmentId { get; init; }
    public VideoSource Source { get; init; } = new();
    public int Revision { get; set; }
}
