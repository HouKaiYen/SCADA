using Scada.Server.Modules.DataImport.PointTable;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ManagedSchedule
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Draft { get; set; }
    public string? Published { get; set; }
    public bool Enabled { get; set; }
    public DateTimeOffset? EffectiveAt { get; set; }
}
