namespace Scada.Server.Modules.Energy;

/// <summary>虛擬電表：加總數顆實體電表的功率與累計電量。</summary>
internal sealed class VirtualMeter
{
    public Guid Id { get; init; }
    public required string Name { get; set; }
    public bool ShowPower { get; set; }
    public bool ShowEnergy { get; set; }
    public int Revision { get; set; }
}

internal sealed class VirtualMeterMember
{
    public Guid VirtualMeterId { get; init; }
    public Guid EquipmentId { get; init; }
}
