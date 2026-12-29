namespace Scada.Server.Modules.Energy;

/// <summary>水電表歷史儲存的案場預設，電表與水表共用一列。</summary>
internal sealed class MeterSamplingDefaults
{
    public const int SingleId = 1;

    public int Id { get; init; } = SingleId;
    public int PeriodSec { get; set; }
    public double ChangeBy { get; set; }
    public int Revision { get; set; }
}

/// <summary>電表或水表的計費設定。</summary>
internal sealed class TariffSettings
{
    public required string Kind { get; init; }
    public Guid? BillingEquipmentId { get; set; }
    public Guid? BillingVirtualMeterId { get; set; }
    public int? Caliber { get; set; }
    public int Revision { get; set; }
}

internal sealed class TariffShownPlan
{
    public required string Kind { get; init; }
    public required string PlanId { get; init; }
}

/// <summary>卡片排列順序的修訂號；順序在 MeterCardPosition。</summary>
internal sealed class MeterCardOrder
{
    public required string Kind { get; init; }
    public int Revision { get; set; }
}

internal sealed class MeterCardPosition
{
    public Guid EquipmentId { get; init; }
    public required string Kind { get; init; }
    public int Position { get; init; }
}
