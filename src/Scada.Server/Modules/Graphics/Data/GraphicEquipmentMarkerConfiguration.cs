using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Graphics;

internal sealed class GraphicEquipmentMarkerConfiguration : IEntityTypeConfiguration<GraphicEquipmentMarker>
{
    public void Configure(EntityTypeBuilder<GraphicEquipmentMarker> entity)
    {
        entity.ToTable("scada_graphic_equipment_markers", table =>
        {
            table.HasComment("設備在圖控版面上的位置");
            table.HasCheckConstraint("ck_graphic_equipment_markers_position", "x BETWEEN 0 AND 100 AND y BETWEEN 0 AND 100");
        });
        entity.HasKey(item => new { item.SubsystemId, item.PageId, item.EquipmentId })
            .HasName("pk_graphic_equipment_markers");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32).HasComment("子系統代碼");
        entity.Property(item => item.PageId).HasColumnName("page_id").HasComment("頁面識別碼");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.X).HasColumnName("x").HasComment("水平位置，圖面寬度的百分比");
        entity.Property(item => item.Y).HasColumnName("y").HasComment("垂直位置，圖面高度的百分比");
        entity.HasOne<GraphicPage>().WithMany().HasForeignKey(item => new { item.SubsystemId, item.PageId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_graphic_equipment_markers_page");
        entity.HasOne<EquipmentItem>().WithMany().HasForeignKey(item => item.EquipmentId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_graphic_equipment_markers_equipment");
    }
}
