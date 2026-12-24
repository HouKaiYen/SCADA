using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.EquipmentControl;

internal sealed class EquipmentControlAuditConfiguration : IEntityTypeConfiguration<EquipmentControlAudit>
{
    public void Configure(EntityTypeBuilder<EquipmentControlAudit> entry)
    {
        entry.ToTable("scada_equipment_control_audit");
        entry.HasKey(item => item.Id);
        entry.Property(item => item.Id).HasComment("指令識別碼");
        entry.Property(item => item.PointId).HasComment("控制的點位識別碼");
        entry.Property(item => item.Actor).HasComment("下指令的帳號或系統");
        entry.Property(item => item.Source).HasComment("指令來源：手動、排程或連動");
        entry.Property(item => item.TargetKind).HasMaxLength(16).HasDefaultValue("control")
            .HasComment("對象種類：control 設備控制、arming 點位警報開關");
        entry.Property(item => item.Value).HasComment("要寫入的值；警報開關為 1 開啟、0 關閉");
        entry.Property(item => item.AcceptedAt).HasComment("受理時間");
        entry.Property(item => item.ExecutedAt).HasComment("實際寫入時間；尚未寫入為空");
        entry.Property(item => item.Outcome).HasComment("結果：pending 處理中、成功或失敗原因");
        entry.Property(item => item.Feedback).HasComment("實際值確認結果");
        entry.Property(item => item.ObservedValue).HasComment("實際值點位讀到的值");
        entry.ToTable(table =>
        {
            table.HasComment("設備控制紀錄：每個受理的控制指令一筆");
            table.HasCheckConstraint("ck_equipment_control_audit_target_kind", "\"TargetKind\" IN ('control', 'arming')");
        });
    }
}
