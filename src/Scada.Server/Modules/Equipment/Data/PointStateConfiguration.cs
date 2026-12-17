using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class PointStateConfiguration : IEntityTypeConfiguration<PointState>
{
    public void Configure(EntityTypeBuilder<PointState> entity)
    {
        entity.ToTable("scada_point_states", table =>
        {
            table.HasComment("多狀態點位的代碼對照（代碼對照、位元欄位、多位元組合共用）");
            table.HasCheckConstraint("ck_point_states_text", "length(trim(text)) > 0");
            table.HasCheckConstraint("ck_point_states_level", "level IN (1, 3, 5)");
        });
        entity.HasKey(item => new { item.PointId, item.Code }).HasName("pk_point_states");
        entity.Property(item => item.PointId).HasColumnName("point_id").HasComment("設備點位識別碼");
        entity.Property(item => item.Code).HasColumnName("code").HasComment("代碼（十進位）");
        entity.Property(item => item.Text).HasColumnName("text").HasMaxLength(64).HasComment("此代碼顯示的文字");
        entity.Property(item => item.Level).HasColumnName("level").HasComment("警報等級：1 重大、3 一般、5 提示；空值不產生警報");
        entity.Property(item => item.Icon).HasColumnName("icon").HasMaxLength(64).HasComment("此代碼在卡片與標記上的圖示；空值沿用點位圖示");
        entity.Property(item => item.IconState).HasColumnName("icon_state").HasMaxLength(32).HasComment("圖示外觀，例如 running、stopped；空值依開關判斷");
        entity.Property(item => item.IsOn).HasColumnName("is_on").HasDefaultValue(false).HasComment("只有兩個代碼時，此代碼代表開（運轉）；每個點位最多一個");
        entity.HasOne<EquipmentPoint>().WithMany().HasForeignKey(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_point_states_point");
        entity.HasIndex(item => item.PointId).IsUnique().HasFilter("is_on").HasDatabaseName("ux_point_states_on");
    }
}
