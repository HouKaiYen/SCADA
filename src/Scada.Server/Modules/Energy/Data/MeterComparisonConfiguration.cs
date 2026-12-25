using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy;

internal sealed class MeterComparisonConfiguration : IEntityTypeConfiguration<MeterComparison>
{
    public void Configure(EntityTypeBuilder<MeterComparison> entity)
    {
        entity.ToTable("scada_meter_comparisons", table =>
        {
            table.HasComment("使用者的能源分析比較設定");
            table.HasCheckConstraint("ck_meter_comparisons_kind", "kind IN ('electric', 'water')");
            table.HasCheckConstraint("ck_meter_comparisons_total",
                "total_equipment_id IS NULL OR total_virtual_meter_id IS NULL");
        });
        entity.HasKey(item => new { item.Username, item.Kind }).HasName("pk_meter_comparisons");
        entity.Property(item => item.Username).HasColumnName("username").HasComment("帳號名稱");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型");
        entity.Property(item => item.TotalEquipmentId).HasColumnName("total_equipment_id").HasComment("總表為實體表時的設備");
        entity.Property(item => item.TotalVirtualMeterId).HasColumnName("total_virtual_meter_id")
            .HasComment("總表為虛擬電表時的識別碼");
        entity.HasOne<Account>().WithMany().HasForeignKey(item => item.Username)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_comparisons_account");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.TotalEquipmentId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_meter_comparisons_total_equipment");
        entity.HasOne<VirtualMeter>().WithMany().HasForeignKey(item => item.TotalVirtualMeterId)
            .OnDelete(DeleteBehavior.SetNull).HasConstraintName("fk_meter_comparisons_total_virtual_meter");
    }
}

internal sealed class MeterComparisonSubjectConfiguration : IEntityTypeConfiguration<MeterComparisonSubject>
{
    public void Configure(EntityTypeBuilder<MeterComparisonSubject> entity)
    {
        entity.ToTable("scada_meter_comparison_subjects", table =>
        {
            table.HasComment("使用者勾選的比較對象");
            table.HasCheckConstraint("ck_meter_comparison_subjects_target",
                "(equipment_id IS NULL) <> (virtual_meter_id IS NULL)");
        });
        entity.HasKey(item => item.Id).HasName("pk_meter_comparison_subjects");
        entity.Property(item => item.Id).HasColumnName("id").UseIdentityAlwaysColumn().HasComment("流水號");
        entity.Property(item => item.Username).HasColumnName("username").HasComment("帳號名稱");
        entity.Property(item => item.Kind).HasColumnName("kind").HasMaxLength(16).HasComment("表的類型");
        entity.Property(item => item.Position).HasColumnName("position").HasComment("勾選清單中的順序");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("實體表的設備；虛擬電表時為空");
        entity.Property(item => item.VirtualMeterId).HasColumnName("virtual_meter_id").HasComment("虛擬電表；實體表時為空");
        entity.HasOne<MeterComparison>().WithMany().HasForeignKey(item => new { item.Username, item.Kind })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_comparison_subjects_comparison");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_comparison_subjects_equipment");
        entity.HasOne<VirtualMeter>().WithMany().HasForeignKey(item => item.VirtualMeterId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_meter_comparison_subjects_virtual_meter");
    }
}
