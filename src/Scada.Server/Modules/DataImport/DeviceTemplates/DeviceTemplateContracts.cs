using System.Text.Json;

namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>自製設備設定檔；Revision 為 0 時新增。</summary>
internal sealed record DeviceTemplateInput(int Revision, string? Name, string? Protocol, string? SubsystemId, string? MeterKind,
    int Loops, int LoopStride, int RegisterBlock, int CoilBlock, DeviceTemplatePointInput[]? Points);

/// <summary>第 1 迴路的一個點位；Address 為協定位址，由 0 開始（BACnet 為物件編號）。</summary>
/// <remarks>
/// Settings 為由現有設備帶入的其他設定（解碼、狀態、警報、歷史儲存等），欄位與設備點位相同，
/// 識別碼改為設定檔內的位址或點位順序；伺服器原樣保存，建立設備時由點位發布檢查。
/// </remarks>
internal sealed record DeviceTemplatePointInput(string? Name, string? Area, int Address, string? Format, bool? LowWordFirst,
    bool? SwapBytes, int? Decimals, string? Unit, string? MeterItem, bool? Writable, JsonElement? Settings = null);

internal sealed record DeviceTemplateView(Guid Id, int Revision, string Name, string Protocol, string SubsystemId, string? MeterKind,
    int Loops, int LoopStride, int RegisterBlock, int CoilBlock, DeviceTemplatePointView[] Points);

internal sealed record DeviceTemplatePointView(string Name, string Area, int Address, string? Format, bool LowWordFirst,
    bool SwapBytes, int? Decimals, string Unit, string? MeterItem, bool Writable, JsonElement? Settings);
