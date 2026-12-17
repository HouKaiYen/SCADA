using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRuleConfiguration : IEntityTypeConfiguration<EquipmentInterlockRule>
{
    public void Configure(EntityTypeBuilder<EquipmentInterlockRule> rules)
    {
        rules.ToTable("scada_equipment_interlock_rules");
        rules.HasKey(rule => rule.Id);
        rules.Property(rule => rule.Revision).IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        rules.Property(rule => rule.DefinitionJson).HasColumnType("jsonb")
            .HasComment("規則內容（條件與動作）");
        rules.Property(item => item.Id).HasComment("規則識別碼");
        rules.Property(item => item.Enabled).HasComment("是否啟用");
        rules.Property(item => item.WasTrue).HasComment("上次判斷時條件是否成立（用於只在成立瞬間觸發）");
        rules.ToTable(table => table.HasComment("連動規則"));
    }
}
