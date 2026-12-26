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
            .HasComment("對象種類：control 設備控制、arming 點位警報開關、rule 連動規則紀錄、button 按下虛擬按鍵、group 套用控制群組、release 交還設備自動控制");
        entry.Property(item => item.SourceName).HasComment("來源名稱：手動為操作帳號，排程為排程名稱，連動為規則名稱");
        entry.Property(item => item.ScheduleId).HasComment("送出指令的排程識別碼；非排程指令為空");
        entry.Property(item => item.Value).HasComment("要寫入的值；警報開關為 1 開啟、0 關閉；交還固定為 0");
        entry.Property(item => item.AcceptedAt).HasComment("受理時間");
        entry.Property(item => item.ExecutedAt).HasComment("實際寫入時間；尚未寫入為空");
        entry.Property(item => item.Outcome).HasComment("結果：pending 處理中、成功或失敗原因");
        entry.Property(item => item.Feedback).HasComment("實際值確認結果");
        entry.Property(item => item.ObservedValue).HasComment("實際值點位讀到的值");
        entry.Property(item => item.Reason).HasMaxLength(32).HasComment(
            "未執行或失敗原因：holiday 假日例外、invalidTarget 對象或值無效、forbidden 權限不足、superseded 被同時的指令覆蓋、writeFailed 寫入失敗、timedOut 回饋逾時、missed 停機錯過、inputUnavailable 輸入資料不可用、oscillation 震盪暫停、outOfRange 超出設定範圍、paused 連動全部暫停、noRules 沒有連動使用、notReleasable 點位不能交還");
        entry.Property(item => item.Detail).HasComment("紀錄動作的文字，或未執行原因的補充說明");
        entry.Property(item => item.OverriddenById).HasComment("之後覆蓋本指令的指令識別碼；未被覆蓋為空");
        // 依對象查最近紀錄
        entry.HasIndex(item => new { item.PointId, item.TargetKind, item.AcceptedAt }).IsDescending(false, false, true);
        entry.HasIndex(item => item.ScheduleId);
        // 操作紀錄與稽核依時間由新到舊分頁
        entry.HasIndex(item => new { item.AcceptedAt, item.Id });
        // 控制衝突只看被覆蓋的指令
        entry.HasIndex(item => item.OverriddenById).HasFilter("\"OverriddenById\" IS NOT NULL");
        entry.ToTable(table =>
        {
            table.HasComment("設備控制紀錄：每個受理的控制指令一筆");
            table.HasCheckConstraint("ck_equipment_control_audit_target_kind", "\"TargetKind\" IN ('control', 'arming', 'rule', 'button', 'group', 'release')");
        });
    }
}
