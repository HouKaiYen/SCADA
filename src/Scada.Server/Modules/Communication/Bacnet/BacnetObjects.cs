using System.IO.BACnet;

namespace Scada.Server.Modules.Communication.Bacnet;

/// <summary>可作為點位的九種 BACnet 物件：對外的類型名稱、顯示縮寫與能否寫入；清單順序即顯示順序。</summary>
internal static class BacnetObjects
{
    public const int MaxInstance = 4194302;
    public const int PresentValue = (int)BacnetPropertyIds.PROP_PRESENT_VALUE;

    internal sealed record Kind(string Area, string Code, BacnetObjectTypes Type, bool Writable);

    public static readonly IReadOnlyList<Kind> Kinds =
    [
        new("binaryInput", "BI", BacnetObjectTypes.OBJECT_BINARY_INPUT, false),
        new("binaryOutput", "BO", BacnetObjectTypes.OBJECT_BINARY_OUTPUT, true),
        new("binaryValue", "BV", BacnetObjectTypes.OBJECT_BINARY_VALUE, true),
        new("analogInput", "AI", BacnetObjectTypes.OBJECT_ANALOG_INPUT, false),
        new("analogOutput", "AO", BacnetObjectTypes.OBJECT_ANALOG_OUTPUT, true),
        new("analogValue", "AV", BacnetObjectTypes.OBJECT_ANALOG_VALUE, true),
        new("multiStateInput", "MSI", BacnetObjectTypes.OBJECT_MULTI_STATE_INPUT, false),
        new("multiStateOutput", "MSO", BacnetObjectTypes.OBJECT_MULTI_STATE_OUTPUT, true),
        new("multiStateValue", "MSV", BacnetObjectTypes.OBJECT_MULTI_STATE_VALUE, true)
    ];

    public static Kind? ByArea(string? area) => Kinds.FirstOrDefault(kind => kind.Area == area);

    public static Kind? ByType(int objectType) => Kinds.FirstOrDefault(kind => (int)kind.Type == objectType);

    /// <summary>以「類型-編號」表示，例如 AI-3；不在九種內的類型顯示代碼。</summary>
    public static string Format(int objectType, int instance) => $"{ByType(objectType)?.Code ?? $"{objectType}"}-{instance}";

    public static bool IsBinary(string area) => area.StartsWith("binary", StringComparison.Ordinal);

    public static bool IsAnalog(string area) => area.StartsWith("analog", StringComparison.Ordinal);

    public static bool IsMultiState(string area) => area.StartsWith("multiState", StringComparison.Ordinal);
}
