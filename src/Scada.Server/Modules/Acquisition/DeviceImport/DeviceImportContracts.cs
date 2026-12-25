using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Acquisition.DeviceImport;

/// <summary>依設備設定檔展開後的匯入內容；設定檔本身不送到伺服器。</summary>
internal sealed record DeviceImportInput(ImportConnection? Connection, ImportModule? Module, int? RegisterBlock,
    int? CoilBlock, ImportEquipment[]? Equipment);

/// <summary>既有連線只填 Id；新的 TCP 連線填 Host 與 Port。</summary>
internal sealed record ImportConnection(Guid? Id, string? Host, int? Port);

/// <summary>既有模組只填 Id；新模組填 UnitId 與名稱。</summary>
internal sealed record ImportModule(Guid? Id, int? UnitId, string? Name);

internal sealed record ImportEquipment(string? Name, string? SubsystemId, Guid? PageId, string? Icon, ImportMeter? Meter,
    ImportPoint[]? Points);

/// <summary>能源管理的表；通訊模組為本次匯入的模組。</summary>
internal sealed record ImportMeter(string? Kind);

/// <summary>一個點位：起始位址與設定；Settings 的 Id 與 AddressId 由伺服器指定。</summary>
internal sealed record ImportPoint(string? Area, int Offset, string? MeterItem, PointInput? Settings);

internal sealed record DeviceImportProblem(string Path, string Message);

/// <summary>匯入會建立（或已建立）的數量。</summary>
internal sealed record DeviceImportSummary(int Connections, int Modules, int Equipment, int Points);

internal sealed record DeviceImportView(Guid Id, string Status, DeviceImportProblem[] Problems, DeviceImportSummary Summary);
