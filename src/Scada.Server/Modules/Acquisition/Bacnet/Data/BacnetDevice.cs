using System.Net;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed record BacnetDevice(Guid DeviceId, IPAddress Address, int Port);
