namespace Scada.Server.Modules.Energy;

/// <summary>使用者的比較對象與總表，跟著帳號保存，依電表、水表分開。</summary>
internal sealed class MeterComparison
{
    public required string Username { get; init; }
    public required string Kind { get; init; }
    public Guid? TotalEquipmentId { get; set; }
    public Guid? TotalVirtualMeterId { get; set; }
}

/// <summary>一個比較對象：實體表或虛擬電表擇一。</summary>
internal sealed class MeterComparisonSubject
{
    public long Id { get; init; }
    public required string Username { get; init; }
    public required string Kind { get; init; }
    public int Position { get; init; }
    public Guid? EquipmentId { get; init; }
    public Guid? VirtualMeterId { get; init; }
}
