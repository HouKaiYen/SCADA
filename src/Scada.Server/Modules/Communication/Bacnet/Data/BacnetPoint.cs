using System.Net;

using System.IO.BACnet;

namespace Scada.Server.Modules.Communication.Bacnet;

internal sealed record BacnetPoint(Guid PointId, int ObjectType, int ObjectInstance, int PropertyId)
{
    /// <summary>物件類型的名稱，例如 analogInput；不支援的類型以編號表示。</summary>
    public string Area() => BacnetObjects.ByType(ObjectType)?.Area ?? $"{ObjectType}";

    /// <summary>類比物件（analog input、output、value）；binary 與 multi-state 為狀態。</summary>
    public bool IsAnalog() => (BacnetObjectTypes)ObjectType is BacnetObjectTypes.OBJECT_ANALOG_INPUT
        or BacnetObjectTypes.OBJECT_ANALOG_OUTPUT or BacnetObjectTypes.OBJECT_ANALOG_VALUE;
}
