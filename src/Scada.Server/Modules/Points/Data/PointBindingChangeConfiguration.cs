using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class PointBindingChangeConfiguration : IEntityTypeConfiguration<PointBindingChange>
{
    public void Configure(EntityTypeBuilder<PointBindingChange> changes)
    {
        changes.ToTable("scada_point_binding_changes");
        changes.HasKey(change => change.Id);
        changes.HasIndex(change => new { change.PointId, change.ChangedAt });
    }
}
