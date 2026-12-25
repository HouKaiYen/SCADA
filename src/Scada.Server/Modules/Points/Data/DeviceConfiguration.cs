using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class DeviceConfiguration : IEntityTypeConfiguration<Device>
{
    public void Configure(EntityTypeBuilder<Device> entity)
    {
        entity.ToTable("scada_devices", table => table.HasCheckConstraint("scada_devices_name_check", "length(trim(name)) > 0"));
        entity.HasKey(item => item.Id).HasName("scada_devices_pkey");
        entity.Property(item => item.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()")
            .HasComment("設備識別碼");
        entity.Property(item => item.CategoryCode).HasColumnName("category_code")
            .HasComment("設備類別代碼");
        entity.Property(item => item.Name).HasColumnName("name")
            .HasComment("設備名稱");
        entity.HasOne<DeviceCategory>().WithMany().HasForeignKey(item => item.CategoryCode)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_devices_category_code_fkey");
        entity.Property(item => item.Protocol).HasColumnName("protocol")
            .HasComment("通訊協定，例如 modbus、bacnet、simulation");
        entity.ToTable(table => table.HasComment("設備（通訊站號或通訊模組）"));
    }
}
