using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Modbus;

internal sealed class ModbusPointConfiguration : IEntityTypeConfiguration<ModbusPoint>
{
    public void Configure(EntityTypeBuilder<ModbusPoint> entity)
    {
        entity.ToTable("scada_modbus_points", table => table.HasCheckConstraint("ck_modbus_point_address",
            "area IN ('coil', 'discreteInput', 'inputRegister', 'holdingRegister') AND address BETWEEN 0 AND 65535"));
        entity.HasKey(item => item.PointId).HasName("pk_modbus_points");
        entity.HasOne<Point>().WithOne().HasForeignKey<ModbusPoint>(item => item.PointId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("fk_modbus_points_point");
        entity.Property(item => item.PointId).HasColumnName("point_id").ValueGeneratedNever()
            .HasComment("點位識別碼（對應 scada_points）");
        entity.Property(item => item.Area).HasColumnName("area")
            .HasComment("位址區：coil、discreteInput、inputRegister、holdingRegister");
        entity.Property(item => item.Address).HasColumnName("address")
            .HasComment("位址，0 起算，0–65535");
        entity.ToTable(table => table.HasComment("Modbus 點位位址"));
    }
}
