using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Equipment;

internal sealed class PointArmingConfiguration : IEntityTypeConfiguration<PointArming>
{
    public void Configure(EntityTypeBuilder<PointArming> entity)
    {
        entity.ToTable("scada_point_arming", table =>
        {
            table.HasComment("點位警報開關的目前狀態；沒有資料時視為開啟");
            table.HasCheckConstraint("ck_point_arming_source", "source IN ('manual', 'schedule', 'interlock')");
        });
        entity.HasKey(item => item.PointId).HasName("pk_point_arming");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever().HasComment("設備點位識別碼");
        entity.Property(item => item.Armed).HasColumnName("armed").HasDefaultValue(true).HasSentinel(true).HasComment("開關是否開啟");
        entity.Property(item => item.Source).HasColumnName("source").HasMaxLength(16).HasComment("最後變更來源：manual 手動、schedule 排程、interlock 連動");
        entity.Property(item => item.UpdatedBy).HasColumnName("updated_by").HasMaxLength(80).HasComment("最後變更者帳號；排程與連動為空");
        entity.Property(item => item.UpdatedAt).HasColumnName("updated_at").HasComment("最後變更時間");
        entity.HasOne<PointAlarm>().WithOne().HasForeignKey<PointArming>(item => item.PointId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_point_arming_alarm");
    }
}
