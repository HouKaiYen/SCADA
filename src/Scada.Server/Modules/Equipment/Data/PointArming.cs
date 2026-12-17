namespace Scada.Server.Modules.Equipment;

/// <summary>點位警報開關的目前狀態。</summary>
internal sealed class PointArming
{
    public Guid PointId { get; init; }
    public bool Armed { get; set; } = true;
    public required string Source { get; set; }
    public string? UpdatedBy { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}
