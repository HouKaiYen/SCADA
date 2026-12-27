using System.IO.BACnet;
using Scada.Server.Modules.Acquisition.Decoding;

namespace Scada.Server.Modules.EquipmentControl.ValueEncoding;

/// <summary>
/// 把要控制的邏輯值換成 BACnet Present_Value：類比為 REAL，二進位為列舉 0／1，多狀態為不帶號整數代碼。
/// 解碼方式已由物件類型決定；值無法寫入時為 null。
/// </summary>
internal static class BacnetControlEncoder
{
    public static BacnetValue? Encode(PointDecodingRule rule, double value)
    {
        if (!ControlEncoder.Accepts(rule, value))
        {
            return null;
        }

        return rule.Mode switch
        {
            PointDecodingMode.Analog => new BacnetValue((float)value),
            PointDecodingMode.Direct => new BacnetValue(BacnetApplicationTags.BACNET_APPLICATION_TAG_ENUMERATED,
                (uint)(rule.Invert ? 1 - value : value)),
            PointDecodingMode.CodeMap when value >= 1 => new BacnetValue(
                BacnetApplicationTags.BACNET_APPLICATION_TAG_UNSIGNED_INT, (uint)value),
            _ => null
        };
    }
}
