using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed record EquipmentControlAudit(
    Guid Id, Guid PointId, string Actor, string Source, double Value, DateTimeOffset AcceptedAt)
{
    public DateTimeOffset? ExecutedAt { get; set; }
    public string Outcome { get; set; } = "pending";
    public string? Feedback { get; set; }
    public double? ObservedValue { get; set; }

    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<EquipmentControlAudit>(entry =>
        {
            entry.ToTable("scada_equipment_control_audit");
            entry.HasKey(item => item.Id);
        });
    }
}
