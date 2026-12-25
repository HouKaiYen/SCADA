namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>一個將新增或修改的點位；Changes 為不同的欄位名稱，新增時為空。</summary>
internal sealed record PointTableChange(string Point, bool Added, string[] Changes);

/// <summary>一台有變更的設備。</summary>
internal sealed record PointTableEquipment(string Name, string Subsystem, string? Page, bool Added, PointTableChange[] Points);

internal sealed record PointTableImportView(Guid Id, string Status, IReadOnlyList<PointTableProblem> Problems,
    IReadOnlyList<PointTableEquipment> Equipment, int NewAddresses);
