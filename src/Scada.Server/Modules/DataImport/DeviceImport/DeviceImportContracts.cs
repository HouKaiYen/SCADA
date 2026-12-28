using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>依設備設定檔展開後的匯入內容；設定檔本身不送到伺服器。</summary>
/// <remarks>有 Bacnet 時為 BACnet/IP 型號，不使用連線、模組與區塊大小。</remarks>
internal sealed record DeviceImportInput(ImportConnection? Connection, ImportModule? Module, int? RegisterBlock,
    int? CoilBlock, ImportEquipment[]? Equipment, ImportBacnetDevice? Bacnet = null,
    ImportModuleAddress[]? Addresses = null);

/// <summary>只建立通訊模組時使用的位址，尚未分配給設備。</summary>
internal sealed record ImportModuleAddress(string? Area, int? Offset);

/// <summary>既有連線只填 Id；新的 TCP 連線填 Host 與 Port。</summary>
internal sealed record ImportConnection(Guid? Id, string? Host, int? Port);

/// <summary>既有模組只填 Id；新模組填 UnitId、名稱與選用的設備設定檔型號。</summary>
internal sealed record ImportModule(Guid? Id, int? UnitId, string? Name, string? TemplateName = null);

/// <summary>既有 BACnet 設備只填 Id；新設備填 Host、Port 與名稱。</summary>
internal sealed record ImportBacnetDevice(Guid? Id, string? Host, int? Port, string? Name);

/// <summary>一台設備；RunPointId 為運轉狀態點位，填該點位 Settings 的 Id。</summary>
internal sealed record ImportEquipment(string? Name, string? SubsystemId, Guid? PageId, string? Icon, ImportMeter? Meter,
    ImportPoint[]? Points, Guid? RunPointId = null);

/// <summary>能源管理的表；通訊模組為本次匯入的模組。</summary>
internal sealed record ImportMeter(string? Kind);

/// <summary>一個點位：起始位址（BACnet 的 Area 為物件類型、Offset 為物件編號）與設定；Settings 的 Id 與 AddressId 由伺服器指定。</summary>
/// <remarks>
/// Settings 的 Id 只用來在本次匯入內對應實際值與運轉狀態點位。解碼另外用到的位址（組合位元、小數位與倍率來源）列在
/// Related，以其中的 Id 對應。
/// </remarks>
internal sealed record ImportPoint(string? Area, int Offset, string? MeterItem, PointInput? Settings,
    ImportAddress[]? Related = null);

/// <summary>點位另外用到的位址；Id 為本次匯入的暫時識別碼。</summary>
internal sealed record ImportAddress(Guid Id, string? Area, int Offset);

internal sealed record DeviceImportProblem(string Path, string Message);

/// <summary>匯入會建立（或已建立）的數量。</summary>
internal sealed record DeviceImportSummary(int Connections, int Modules, int Equipment, int Points);

/// <summary>ModuleId 為套用後設備所在的通訊模組或 BACnet 設備；預覽時為空。</summary>
internal sealed record DeviceImportView(Guid Id, string Status, DeviceImportProblem[] Problems, DeviceImportSummary Summary,
    Guid? ModuleId = null);
