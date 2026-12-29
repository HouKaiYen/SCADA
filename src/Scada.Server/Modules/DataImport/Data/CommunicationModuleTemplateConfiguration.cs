using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.DataImport;

internal sealed class CommunicationModuleTemplateConfiguration : IEntityTypeConfiguration<CommunicationModuleTemplate>
{
    public const string UniqueName = "ux_communication_module_templates_name";

    public void Configure(EntityTypeBuilder<CommunicationModuleTemplate> entity)
    {
        entity.ToTable("scada_communication_module_templates", table =>
            table.HasComment("自製通訊模組設定檔，含讀取設定及可移轉的通訊位址"));
        entity.HasKey(item => item.Id).HasName("pk_communication_module_templates");
        entity.HasIndex(item => item.Name).IsUnique().HasDatabaseName(UniqueName);
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("設定檔識別碼");
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(100).HasComment("設定檔名稱，不可重複");
        entity.Property(item => item.Protocol).HasColumnName("protocol").HasMaxLength(8).HasComment("協定：modbus 或 bacnet");
        entity.Property(item => item.RegisterBlock).HasColumnName("register_block").HasComment("一次最多讀取的暫存器數；BACnet 為空");
        entity.Property(item => item.CoilBlock).HasColumnName("coil_block").HasComment("一次最多讀取的線圈與接點數；BACnet 為空");
        entity.Property(item => item.RoundPauseMs).HasColumnName("round_pause_ms")
            .HasComment("每輪讀取完成後的間隔（毫秒）；Modbus 為空");
        entity.Property(item => item.Addresses).HasColumnName("addresses").HasColumnType("jsonb")
            .HasComment("通訊位址清單：區域、位址（BACnet 為物件編號）與備註");
    }
}
