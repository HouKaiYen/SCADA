using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.DataImport;

internal sealed class DeviceTemplateConfiguration : IEntityTypeConfiguration<DeviceTemplate>
{
    public const string UniqueName = "ux_device_templates_name";

    public void Configure(EntityTypeBuilder<DeviceTemplate> entity)
    {
        entity.ToTable("scada_device_templates", table =>
        {
            table.HasComment("自製的設備設定檔：一種型號的迴路規則與讀取數量；內建的設定檔不在此表");
            table.HasCheckConstraint("ck_device_templates_protocol", "protocol IN ('modbus', 'bacnet')");
            table.HasCheckConstraint("ck_device_templates_meter_kind", "meter_kind IN ('electric', 'water')");
        });
        entity.HasKey(item => item.Id).HasName("pk_device_templates");
        entity.HasIndex(item => item.Name).IsUnique().HasDatabaseName(UniqueName);
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("設定檔識別碼");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(100).HasComment("型號名稱，不可重複");
        entity.Property(item => item.Protocol).HasColumnName("protocol").HasMaxLength(8).HasComment("協定：modbus 或 bacnet");
        entity.Property(item => item.SubsystemId).HasColumnName("subsystem_id").HasMaxLength(32)
            .HasComment("建立設備時所屬的子系統代碼；子系統不需已啟用");
        entity.Property(item => item.MeterKind).HasColumnName("meter_kind").HasMaxLength(8)
            .HasComment("能源管理的表類型：electric 電表、water 水表；其他子系統為空");
        entity.Property(item => item.Loops).HasColumnName("loops").HasComment("最多迴路數（1–64）");
        entity.Property(item => item.LoopStride).HasColumnName("loop_stride").HasComment("相鄰迴路的位址間距（BACnet 為物件編號間距）");
        entity.Property(item => item.RegisterBlock).HasColumnName("register_block").HasComment("一次最多讀取的暫存器數（1–125）");
        entity.Property(item => item.CoilBlock).HasColumnName("coil_block").HasComment("一次最多讀取的線圈與接點數（1–2000）");
        entity.HasMany(item => item.Points).WithOne().HasForeignKey(item => item.TemplateId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_device_template_points_template");
    }
}
