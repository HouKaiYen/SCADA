using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>警報規則指向連動規則的外鍵；由連動端宣告，警報模組不需認得連動規則。</summary>
internal sealed class AutomationAlarmRuleConfiguration : IEntityTypeConfiguration<AlarmRule>
{
    public void Configure(EntityTypeBuilder<AlarmRule> entity) =>
        entity.HasOne<EquipmentInterlockRule>().WithMany().HasForeignKey(item => item.AutomationRuleId)
            .OnDelete(DeleteBehavior.Cascade).HasConstraintName("fk_alarm_rules_automation_rule");
}
