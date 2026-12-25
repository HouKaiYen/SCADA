using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class EquipmentCardCellConfiguration : IEntityTypeConfiguration<EquipmentCardCell>
{
    public void Configure(EntityTypeBuilder<EquipmentCardCell> entity)
    {
        entity.ToTable("scada_equipment_card_cells", table =>
        {
            table.HasComment("設備卡片上點位區塊的排列；沒有資料時為預設排列");
            table.HasCheckConstraint("ck_equipment_card_cells_index", "row_index >= 0 AND column_index >= 0");
        });
        entity.HasKey(item => new { item.EquipmentId, item.RowIndex, item.ColumnIndex }).HasName("pk_equipment_card_cells");
        entity.Property(item => item.EquipmentId).HasColumnName("equipment_id").HasComment("設備識別碼");
        entity.Property(item => item.RowIndex).HasColumnName("row_index").HasComment("列，由上到下，0 起算");
        entity.Property(item => item.ColumnIndex).HasColumnName("column_index").HasComment("欄，由左到右，0 起算");
        entity.Property(item => item.PointId).HasColumnName("point_id").HasComment("此格顯示的設備點位；須為同設備的點位");
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => new { item.EquipmentId, item.PointId })
            .HasPrincipalKey(point => new { point.EquipmentId, point.PointId })
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_equipment_card_cells_point");
        entity.HasIndex(item => new { item.EquipmentId, item.PointId }).IsUnique().HasDatabaseName("ux_equipment_card_cells_point");
    }
}
