namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>自製設備設定檔；Revision 為 0 時新增。</summary>
internal sealed record DeviceTemplateInput(int Revision, string? Name, string? Protocol, string? SubsystemId, string? MeterKind,
    int Loops, int LoopStride, int RegisterBlock, int CoilBlock, DeviceTemplatePointInput[]? Points);

/// <summary>第 1 迴路的一個點位；Address 為協定位址，由 0 開始（BACnet 為物件編號）。</summary>
internal sealed record DeviceTemplatePointInput(string? Name, string? Area, int Address, string? Format, bool? LowWordFirst,
    bool? SwapBytes, int? Decimals, string? Unit, string? MeterItem, bool? Writable);

internal sealed record DeviceTemplateView(Guid Id, int Revision, string Name, string Protocol, string SubsystemId, string? MeterKind,
    int Loops, int LoopStride, int RegisterBlock, int CoilBlock, DeviceTemplatePointView[] Points);

internal sealed record DeviceTemplatePointView(string Name, string Area, int Address, string? Format, bool LowWordFirst,
    bool SwapBytes, int? Decimals, string Unit, string? MeterItem, bool Writable);
