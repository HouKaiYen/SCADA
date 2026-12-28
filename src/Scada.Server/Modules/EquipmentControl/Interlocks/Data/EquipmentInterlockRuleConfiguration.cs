using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed class EquipmentInterlockRuleConfiguration : IEntityTypeConfiguration<EquipmentInterlockRule>
{
    public void Configure(EntityTypeBuilder<EquipmentInterlockRule> rules)
    {
        rules.ToTable("scada_equipment_interlock_rules");
        rules.HasKey(rule => rule.Id).HasName("pk_equipment_interlock_rules");
        rules.Property(rule => rule.Revision).HasColumnName("revision").IsConcurrencyToken()
            .HasComment("修訂號，儲存時比對以偵測多人同時修改");
        rules.Property(rule => rule.DefinitionJson).HasColumnName("definition_json").HasColumnType("jsonb")
            .HasComment("已發布的規則內容（節點圖；舊版為條件與動作），未發布為空");
        rules.Property(rule => rule.DraftJson).HasColumnName("draft_json").HasColumnType("jsonb")
            .HasComment("草稿（名稱與節點圖）");
        rules.Property(rule => rule.RunVersion).HasColumnName("run_version").HasComment("執行版本，發布、啟用與停用時遞增");
        rules.Property(item => item.Id).HasColumnName("id").HasComment("規則識別碼");
        rules.Property(item => item.Enabled).HasColumnName("enabled").HasComment("是否啟用");
        rules.Property(item => item.Name).HasColumnName("name").HasMaxLength(80).HasComment("規則名稱");
        rules.Property(item => item.RuntimeStateJson).HasColumnName("runtime_state_json").HasColumnType("jsonb")
            .HasComment("執行中的即時狀態（各節點結果、計時剩餘秒數與未執行原因）；伺服器啟動時清空");
        rules.Property(item => item.LastTriggeredAt).HasColumnName("last_triggered_at").HasComment("最後一次執行動作的時間");
        rules.Property(item => item.PausedReason).HasColumnName("paused_reason").HasMaxLength(200)
            .HasComment("震盪保護自動暫停的原因；未暫停或已重新啟用時為空");
        rules.ToTable(table => table.HasComment("連動規則"));
    }
}
