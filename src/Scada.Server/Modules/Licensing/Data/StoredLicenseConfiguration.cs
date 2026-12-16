using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Licensing;

internal sealed class StoredLicenseConfiguration : IEntityTypeConfiguration<StoredLicense>
{
    public void Configure(EntityTypeBuilder<StoredLicense> entity)
    {
        entity.ToTable("scada_offline_license", table => table.HasCheckConstraint("scada_offline_license_singleton_check", "singleton"));
        entity.HasKey(item => item.Singleton).HasName("scada_offline_license_pkey");
        entity.Property(item => item.Singleton).HasColumnName("singleton").HasDefaultValueSql("true");
        entity.Property(item => item.Payload).HasColumnName("payload");
        entity.Property(item => item.Signature).HasColumnName("signature");
    }
}
