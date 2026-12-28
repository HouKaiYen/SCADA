using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SitePlanConfiguration : IEntityTypeConfiguration<SitePlan>
{
    public void Configure(EntityTypeBuilder<SitePlan> entity)
    {
        entity.ToTable("scada_site_plans", table =>
        {
            table.HasComment("頁面平面圖的圖檔，多個頁面可共用同一張");
            table.HasCheckConstraint("ck_site_plans_size", "width > 0 AND height > 0");
        });
        entity.HasKey(plan => plan.Id).HasName("pk_site_plans");
        entity.Property(plan => plan.Id).HasColumnName("id").ValueGeneratedNever().HasComment("圖檔識別碼");
        entity.Property(plan => plan.Name).HasColumnName("name").HasMaxLength(255).HasComment("上傳時的檔名");
        entity.Property(plan => plan.MediaType).HasColumnName("media_type").HasMaxLength(32)
            .HasComment("圖檔格式，image/png 或 image/jpeg，依檔案內容判斷");
        entity.Property(plan => plan.Width).HasColumnName("width").HasComment("圖片寬度（像素）");
        entity.Property(plan => plan.Height).HasColumnName("height").HasComment("圖片高度（像素）");
        entity.Property(plan => plan.Content).HasColumnName("content").HasComment("圖檔內容");
        entity.Property(plan => plan.CreatedAt).HasColumnName("created_at")
            .HasComment("上傳時間；沒有頁面使用且超過一天的圖檔於儲存案場配置時清除");
    }
}
