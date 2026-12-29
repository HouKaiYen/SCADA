using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class AutomationSettingConfiguration : IEntityTypeConfiguration<AutomationSetting>
{
    public void Configure(EntityTypeBuilder<AutomationSetting> settings)
    {
        settings.ToTable("scada_automation_settings", table =>
        {
            table.HasComment("全案場連動設定（單一列）");
            table.HasCheckConstraint("ck_automation_settings_single", "id = 1");
        });
        settings.HasKey(item => item.Id).HasName("pk_automation_settings");
        settings.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever().HasComment("固定為 1");
        settings.Property(item => item.Paused).HasColumnName("paused").HasComment("連動總開關是否暫停全部規則");
        settings.Property(item => item.UpdatedBy).HasColumnName("updated_by").HasMaxLength(128).HasComment("最後切換的帳號");
        settings.Property(item => item.UpdatedAt).HasColumnName("updated_at").HasComment("最後切換時間");
    }
}
