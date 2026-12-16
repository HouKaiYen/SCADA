using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed class ModbusPointConfiguration : IEntityTypeConfiguration<ModbusPoint>
{
    public void Configure(EntityTypeBuilder<ModbusPoint> entity)
    {
        entity.ToTable("scada_modbus_points", table => table.HasCheckConstraint("ck_modbus_point_address",
            "area IN ('coil', 'discreteInput', 'inputRegister', 'holdingRegister') AND address BETWEEN 0 AND 65535"));
        entity.HasKey(item => item.PointId);
        entity.HasOne<Point>().WithOne().HasForeignKey<ModbusPoint>(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction);
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever();
        entity.Property(item => item.Area).HasColumnName("area");
        entity.Property(item => item.Address).HasColumnName("address");
    }
}
