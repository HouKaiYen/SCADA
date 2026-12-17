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
        entity.Property(binding => binding.DeviceId).HasColumnName("device_id")
            .HasComment("設備識別碼");
        entity.Property(binding => binding.EffectiveAt).HasColumnName("effective_at")
            .HasComment("設定生效時間");
        entity.Property(binding => binding.OperatingPointId).HasColumnName("operating_point_id")
            .HasComment("運轉狀態點位識別碼");
        entity.Property(binding => binding.OperatingValue).HasColumnName("operating_value")
            .HasComment("點位等於此值時視為運轉");
        entity.Property(binding => binding.FaultPointId).HasColumnName("fault_point_id")
            .HasComment("故障點位識別碼");
        entity.Property(binding => binding.FaultValue).HasColumnName("fault_value")
            .HasComment("點位等於此值時視為故障");
        entity.Property(binding => binding.ValidForSeconds).HasColumnName("valid_for_seconds")
            .HasComment("取樣值的有效秒數，逾時視為未知");
        entity.HasOne<Device>().WithMany().HasForeignKey(binding => binding.DeviceId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(binding => binding.OperatingPointId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Point>().WithMany().HasForeignKey(binding => binding.FaultPointId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.ToTable(table => table.HasComment("設備妥善率的判斷點位設定"));
    }
}
