using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ManagedScheduleConfiguration : IEntityTypeConfiguration<ManagedSchedule>
{
    public void Configure(EntityTypeBuilder<ManagedSchedule> schedule)
    {
        schedule.ToTable("scada_managed_schedules");
        schedule.Property(item => item.Revision).IsConcurrencyToken();
        schedule.Property(item => item.Draft).HasColumnType("jsonb");
        schedule.Property(item => item.Published).HasColumnType("jsonb");
    }
}
