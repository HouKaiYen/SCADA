using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Database;

internal static class EquipmentData
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<DeviceCategory>(entity =>
        {
            entity.ToTable("scada_device_categories");
            entity.HasKey(item => item.Code).HasName("scada_device_categories_pkey");
            entity.Property(item => item.Code).HasColumnName("code");
            entity.Property(item => item.Name).HasColumnName("name");
        });
        model.Entity<Device>(entity =>
        {
            entity.ToTable("scada_devices", table => table.HasCheckConstraint("scada_devices_name_check", "length(trim(name)) > 0"));
            entity.HasKey(item => item.Id).HasName("scada_devices_pkey");
            entity.Property(item => item.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
            entity.Property(item => item.CategoryCode).HasColumnName("category_code");
            entity.Property(item => item.Name).HasColumnName("name");
            entity.HasOne<DeviceCategory>().WithMany().HasForeignKey(item => item.CategoryCode)
                .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_devices_category_code_fkey");
            entity.Property(item => item.Protocol).HasColumnName("protocol");
        });
        model.Entity<Point>(entity =>
        {
            entity.ToTable("scada_points", table => table.HasCheckConstraint("scada_points_name_check", "length(trim(name)) > 0"));
            entity.HasKey(item => item.Id).HasName("scada_points_pkey");
            entity.Property(item => item.Id).HasColumnName("id").HasDefaultValueSql("gen_random_uuid()");
            entity.Property(item => item.DeviceId).HasColumnName("device_id");
            entity.Property(item => item.Name).HasColumnName("name");
            entity.Property(item => item.Enabled).HasColumnName("enabled").HasDefaultValue(false);
            entity.Property(item => item.IsCalculated).HasColumnName("is_calculated").HasDefaultValue(false);
            entity.HasOne<Device>().WithMany().HasForeignKey(item => item.DeviceId)
                .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_points_device_id_fkey");
        });
        model.Entity<PointBinding>(entity =>
        {
            entity.ToTable("scada_point_bindings", table => table.HasCheckConstraint("scada_point_bindings_address_check", "length(trim(address)) > 0"));
            entity.HasKey(item => item.PointId).HasName("scada_point_bindings_pkey");
            entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
            entity.Property(item => item.Address).HasColumnName("address");
            entity.HasOne<Point>().WithOne().HasForeignKey<PointBinding>(item => item.PointId)
                .OnDelete(DeleteBehavior.NoAction).HasConstraintName("scada_point_bindings_point_id_fkey");
        });
        model.Entity<StoredLicense>(entity =>
        {
            entity.ToTable("scada_offline_license", table => table.HasCheckConstraint("scada_offline_license_singleton_check", "singleton"));
            entity.HasKey(item => item.Singleton).HasName("scada_offline_license_pkey");
            entity.Property(item => item.Singleton).HasColumnName("singleton").HasDefaultValueSql("true");
            entity.Property(item => item.Payload).HasColumnName("payload");
            entity.Property(item => item.Signature).HasColumnName("signature");
        });
    }

    internal sealed record DeviceCategory(string Code, string Name);
    internal sealed record Device(Guid Id, string CategoryCode, string Name, string? Protocol);
    internal sealed record Point(Guid Id, Guid DeviceId, string Name, bool Enabled, bool IsCalculated);
    internal sealed record PointBinding(Guid PointId, string Address);
    internal sealed record StoredLicense(bool Singleton, string Payload, string Signature);
}
