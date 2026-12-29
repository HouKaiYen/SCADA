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
        entity.HasKey(item => item.Id);
        entity.HasIndex(item => item.Name).IsUnique().HasDatabaseName(UniqueName);
        entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever();
        entity.Property(item => item.Revision).HasColumnName("revision").IsConcurrencyToken();
        entity.Property(item => item.Name).HasColumnName("name").HasMaxLength(100);
        entity.Property(item => item.Protocol).HasColumnName("protocol").HasMaxLength(8);
        entity.Property(item => item.RegisterBlock).HasColumnName("register_block");
        entity.Property(item => item.CoilBlock).HasColumnName("coil_block");
        entity.Property(item => item.RoundPauseMs).HasColumnName("round_pause_ms");
        entity.Property(item => item.Addresses).HasColumnName("addresses").HasColumnType("jsonb");
    }
}
