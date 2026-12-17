using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class DeviceCategoryConfiguration : IEntityTypeConfiguration<DeviceCategory>
{
    public void Configure(EntityTypeBuilder<DeviceCategory> entity)
    {
        entity.ToTable("scada_device_categories");
        entity.HasKey(item => item.Code).HasName("scada_device_categories_pkey");
        entity.Property(item => item.Code).HasColumnName("code")
            .HasComment("類別代碼");
        entity.Property(item => item.Name).HasColumnName("name")
            .HasComment("類別名稱");
        entity.ToTable(table => table.HasComment("設備類別"));
    }
}
