using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Reliability;

internal sealed class ReliabilityBindingConfiguration : IEntityTypeConfiguration<ReliabilityBinding>
{
    public void Configure(EntityTypeBuilder<ReliabilityBinding> entity)
    {
        entity.ToTable("scada_reliability_bindings", table =>
            table.HasCheckConstraint("scada_reliability_valid_for_check", "valid_for_seconds BETWEEN 1 AND 86400"));
        entity.HasKey(binding => new { binding.DeviceId, binding.EffectiveAt });
        entity.Property(binding => binding.DeviceId).HasColumnName("device_id");
        entity.Property(binding => binding.EffectiveAt).HasColumnName("effective_at");
        entity.Property(binding => binding.OperatingPointId).HasColumnName("operating_point_id");
        entity.Property(binding => binding.OperatingValue).HasColumnName("operating_value");
        entity.Property(binding => binding.FaultPointId).HasColumnName("fault_point_id");
        entity.Property(binding => binding.FaultValue).HasColumnName("fault_value");
        entity.Property(binding => binding.ValidForSeconds).HasColumnName("valid_for_seconds");
        entity.HasOne<Device>().WithMany().HasForeignKey(binding => binding.DeviceId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(binding => binding.OperatingPointId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(binding => binding.FaultPointId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
