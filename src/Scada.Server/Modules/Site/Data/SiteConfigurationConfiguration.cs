using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Site;

internal sealed class SiteConfigurationConfiguration : IEntityTypeConfiguration<SiteConfiguration>
{
    public void Configure(EntityTypeBuilder<SiteConfiguration> entity)
    {
        entity.ToTable("scada_site_configuration", table =>
        {
            table.HasComment("案場配置的版本（單列），整份頁面與子系統設定儲存時遞增");
            table.HasCheckConstraint("ck_site_configuration_singleton", "singleton");
        });
        entity.HasKey(item => item.Singleton).HasName("pk_site_configuration");
        entity.Property(item => item.Singleton).HasColumnName("singleton").ValueGeneratedNever()
            .HasComment("固定為 true，確保只有一列");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(SiteConfiguration.MaxNameLength)
            .HasComment("案場名稱，顯示於頁首；未設定為空");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.Property(item => item.PublicViewRevision).HasColumnName("public_view_revision").HasDefaultValue(0)
            .HasComment("免登入查看設定的修訂號，與案場配置分開遞增");
        entity.Property(item => item.PublicViewExternal).HasColumnName("public_view_external").HasDefaultValue(false)
            .HasComment("是否允許經對外入口連入者免登入查看開放的子系統");
    }
}
