namespace Scada.Server.Modules.Energy;

/// <summary>一台水電表的能源管理設定；沒有資料列的能源管理設備視為電表、顯示全部項目。</summary>
internal sealed class Meter
{
    public Guid EquipmentId { get; init; }
    public required string Kind { get; set; }
    public Guid? ModuleId { get; set; }

    /// <summary>是否自選量測項目；否則為該類型的全部項目。</summary>
    public bool CustomItems { get; set; }

    public int Revision { get; set; }
}

/// <summary>量測項目（measure）或卡片顯示項目（display）的勾選。</summary>
internal sealed class MeterItemSelection
{
    public Guid EquipmentId { get; init; }
    public required string Usage { get; init; }
    public required string Item { get; init; }
}

/// <summary>設備點位對應的量測項目。</summary>
internal sealed class MeterPointItem
{
    public Guid PointId { get; init; }
    public Guid EquipmentId { get; init; }
    public required string Item { get; set; }
}
