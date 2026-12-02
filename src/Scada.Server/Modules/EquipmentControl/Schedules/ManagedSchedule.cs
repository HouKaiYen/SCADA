using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ManagedSchedule
{
    public Guid Id { get; init; }
    public int Revision { get; set; }
    public required string Draft { get; set; }
    public string? Published { get; set; }
    public bool Enabled { get; set; }
    public DateTimeOffset? EffectiveAt { get; set; }

    internal static void Configure(ModelBuilder model)
    {
        model.Entity<ManagedSchedule>(schedule =>
        {
            schedule.ToTable("scada_managed_schedules");
            schedule.Property(item => item.Revision).IsConcurrencyToken();
            schedule.Property(item => item.Draft).HasColumnType("jsonb");
            schedule.Property(item => item.Published).HasColumnType("jsonb");
        });
    }
}
