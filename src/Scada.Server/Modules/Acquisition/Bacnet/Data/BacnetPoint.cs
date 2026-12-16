using System.Net;

namespace Scada.Server.Modules.Acquisition.Bacnet;

internal sealed record BacnetPoint(Guid PointId, int ObjectType, int ObjectInstance, int PropertyId);
