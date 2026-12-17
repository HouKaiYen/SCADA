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
        changes.Property(item => item.Id).HasComment("紀錄識別碼");
        changes.Property(item => item.PointId).HasComment("點位識別碼");
        changes.Property(item => item.PreviousAddress).HasComment("變更前位址");
        changes.Property(item => item.Address).HasComment("變更後位址");
        changes.Property(item => item.Actor).HasComment("變更者帳號");
        changes.Property(item => item.ChangedAt).HasComment("變更時間");
        changes.ToTable(table => table.HasComment("點位位址變更紀錄"));
    }
}
