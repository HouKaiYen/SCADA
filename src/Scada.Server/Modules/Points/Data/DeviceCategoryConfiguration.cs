using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class DeviceCategoryConfiguration : IEntityTypeConfiguration<DeviceCategory>
{
    public void Configure(EntityTypeBuilder<DeviceCategory> entity)
    {
        entity.ToTable("scada_device_categories");
        entity.HasKey(item => item.Code).HasName("scada_device_categories_pkey");
        entity.Property(item => item.Code).HasColumnName("code");
        entity.Property(item => item.Name).HasColumnName("name");
    }
}
