using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Points;

internal sealed class PointConfiguration : IEntityTypeConfiguration<Point>
{
    public void Configure(EntityTypeBuilder<Point> entity)
    {
        entity.ToTable("scada_points", table => table.HasCheckConstraint("scada_points_name_check", "length(trim(name)) > 0"));
        entity.HasKey(item => item.Id).HasName("scada_points_pkey");
        entity.Property(item => item.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()")
            .HasComment("點位識別碼");
        entity.Property(item => item.DeviceId).HasColumnName("device_id")
            .HasComment("所屬設備識別碼");
        entity.Property(item => item.Name).HasColumnName("name")
            .HasComment("點位名稱");
        entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(false)
            .HasComment("是否啟用（啟用才採集並計入額度）");
        entity.Property(item => item.IsCalculated).HasColumnName("is_calculated").HasDefaultValue(false)
            .HasComment("是否為計算點位（不計入額度）");
        entity.Property(item => item.Note).HasColumnName("note").HasMaxLength(200)
            .HasComment("備註（通訊位址的說明）");
        entity.HasIndex(item => item.DeviceId).HasDatabaseName("ix_points_device");
        entity.HasOne<Device>().WithMany().HasForeignKey(item => item.DeviceId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_points_device_id_fkey");
        entity.ToTable(table => table.HasComment("點位：原始點位（通訊位址）或計算點位（由解碼產生）"));
    }
}
