using Scada.Server.Modules.Acquisition.Sampling;
using System.Net;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed record BacnetDevice(Guid DeviceId, IPAddress Address, int Port)
{
    /// <summary>停用時採集不讀取此設備。</summary>
    public bool Enabled { get; init; } = true;

    /// <summary>每輪讀完後休息多久再讀下一輪；0 為立即再讀。</summary>
    public int RoundPauseMs { get; init; } = RoundPause.Network;
}
