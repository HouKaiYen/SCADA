using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.DataImport;

internal sealed class DeviceTemplatePointConfiguration : IEntityTypeConfiguration<DeviceTemplatePoint>
{
    public void Configure(EntityTypeBuilder<DeviceTemplatePoint> entity)
    {
        entity.ToTable("scada_device_template_points", table => table.HasComment("設備設定檔第 1 迴路的點位"));
        entity.HasKey(item => new { item.TemplateId, item.Position }).HasName("pk_device_template_points");
        entity.Property(item => item.TemplateId).HasColumnName("template_id").HasComment("所屬設定檔");
        entity.Property(item => item.Position).HasColumnName("position").ValueGeneratedNever().HasComment("在點位表中的順序，由 0 開始");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(100).HasComment("點位名稱");
        entity.Property(item => item.Area).HasColumnName("area").HasMaxLength(20)
            .HasComment("Modbus 區段（例如 holdingRegister）或 BACnet 物件類型（例如 analogInput）");
        entity.Property(item => item.Address).HasColumnName("address").HasComment("第 1 迴路的協定位址，由 0 開始；BACnet 為物件編號");
        entity.Property(item => item.Format).HasColumnName("format").HasMaxLength(8)
            .HasComment("暫存器的資料型別，例如 uint16、float32；空值為 uint16");
        entity.Property(item => item.LowWordFirst).HasColumnName("low_word_first").HasComment("低字組在前（Word swap）：多個暫存器時低位字在前，16 位元不適用");
        entity.Property(item => item.SwapBytes).HasColumnName("swap_bytes").HasComment("位元組交換（Byte swap）：每個暫存器的高低位元組對調");
        entity.Property(item => item.Decimals).HasColumnName("decimals").HasComment("小數位數；空值為 0");
        entity.Property(item => item.Unit).HasColumnName("unit").HasMaxLength(32).HasComment("單位");
        entity.Property(item => item.MeterItem).HasColumnName("meter_item").HasMaxLength(32)
            .HasComment("能源管理的表：此點位代表的量測項目；其他為空");
        entity.Property(item => item.Writable).HasColumnName("writable").HasComment("建立的點位可否控制");
        entity.Property(item => item.Settings).HasColumnName("settings").HasColumnType("jsonb")
            .HasComment("由現有設備帶入的其他設定：解碼方式、狀態文字、警報、歷史儲存等；沒有時為空");
    }
}
