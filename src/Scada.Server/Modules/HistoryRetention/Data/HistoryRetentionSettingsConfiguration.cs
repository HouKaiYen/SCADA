using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.HistoryRetention;

internal sealed class HistoryRetentionSettingsConfiguration : IEntityTypeConfiguration<HistoryRetentionSettings>
{
    public void Configure(EntityTypeBuilder<HistoryRetentionSettings> entity)
    {
        entity.ToTable("scada_history_retention", table =>
        {
            table.HasComment("歷史讀值的保存期限（單一列）；沒有資料列時使用預設 3 年");
            table.HasCheckConstraint("ck_history_retention_single", "id = 1");
            table.HasCheckConstraint("ck_history_retention_years",
                "point_years BETWEEN 1 AND 20 AND energy_years BETWEEN 1 AND 20");
        });
        entity.HasKey(item => item.Id).HasName("pk_history_retention");
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("固定為 1");
        entity.Property(item => item.PointYears).HasColumnName("point_years").HasComment("一般點位的保存年數");
        entity.Property(item => item.EnergyYears).HasColumnName("energy_years")
            .HasComment("能源管理設備（電表與水表）點位的保存年數");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，偵測多人同時修改");
    }
}
