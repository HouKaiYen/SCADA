using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Licensing;

internal sealed class StoredLicenseConfiguration : IEntityTypeConfiguration<StoredLicense>
{
    public void Configure(EntityTypeBuilder<StoredLicense> entity)
    {
        entity.ToTable("scada_offline_license", table => table.HasCheckConstraint("scada_offline_license_singleton_check", "singleton"));
        entity.HasKey(item => item.Singleton).HasName("scada_offline_license_pkey");
        entity.Property(item => item.Singleton).HasColumnName("singleton").HasDefaultValueSql("true")
            .HasComment("固定為 true，確保只有一列");
        entity.Property(item => item.Payload).HasColumnName("payload")
            .HasComment("授權內容");
        entity.Property(item => item.Signature).HasColumnName("signature")
            .HasComment("授權內容的數位簽章");
        entity.Property(item => item.LastPresentAt).HasColumnName("last_present_at").HasDefaultValueSql("now()")
            .HasComment("最後一次讀到授權隨身碟的時間");
        entity.Property(item => item.MissingSeconds).HasColumnName("missing_seconds").HasDefaultValue(0)
            .HasComment("授權隨身碟已移除的秒數，取時鐘與累計執行時間較大者；插著時為 0");
        entity.Property(item => item.LatestAt).HasColumnName("latest_at").HasDefaultValueSql("now()")
            .HasComment("曾經到達的最晚時間，用來判斷到期，調回電腦時間不會變小");
        entity.ToTable(table => table.HasComment("離線授權（單列）"));
    }
}
