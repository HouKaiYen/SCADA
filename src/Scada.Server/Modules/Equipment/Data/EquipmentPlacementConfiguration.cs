using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentPlacementConfiguration : IEntityTypeConfiguration<EquipmentPlacement>
{
    public void Configure(EntityTypeBuilder<EquipmentPlacement> entity)
    {
        entity.ToTable("scada_equipment_placements", table => table.HasComment("設備另外出現的平面圖頁（所在頁面記在設備本身）"));
        entity.HasKey(item => new { item.EquipmentId, item.SubsystemId, item.PageId }).HasName("pk_equipment_placements");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("出現在哪個子系統");
        entity.Property(item => item.PageId).HasColumnName("page_id").HasComment("出現在哪個平面圖頁");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_placements_equipment");
        entity.HasOne<SiteSubsystemPage>().WithMany().HasForeignKey(item => new { item.SubsystemId, item.PageId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_placements_subsystem_page");
        entity.HasIndex(item => new { item.SubsystemId, item.PageId }).HasDatabaseName("ix_equipment_placements_page");
    }
}
