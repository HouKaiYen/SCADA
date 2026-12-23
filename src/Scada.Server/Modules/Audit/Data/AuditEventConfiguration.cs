using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Scada.Server.Modules.Audit;

internal sealed class AuditEventConfiguration : IEntityTypeConfiguration<AuditEvent>
{
    public void Configure(EntityTypeBuilder<AuditEvent> events)
    {
        events.ToTable("scada_audit_events");
        events.HasKey(item => item.Id);
        events.HasIndex(item => item.OccurredAt);
        events.Property(item => item.Id).HasComment("紀錄識別碼");
        events.Property(item => item.OccurredAt).HasComment("發生時間");
        events.Property(item => item.Actor).HasComment("操作者帳號");
        events.Property(item => item.Operation).HasComment("操作名稱");
        events.Property(item => item.Target).HasComment("操作對象");
        events.Property(item => item.StatusCode).HasComment("處理結果的 HTTP 狀態碼");
        events.Property(item => item.SourceIp).HasMaxLength(AuditRequestDetails.SourceIpLength).HasComment("來源 IP，取自連線的遠端位址，不採信 X-Forwarded-For；伺服器自身寫入的紀錄為空");
        events.Property(item => item.UserAgent).HasMaxLength(AuditRequestDetails.UserAgentLength).HasComment("瀏覽器資訊（User-Agent），最多 512 字元；伺服器自身寫入的紀錄為空");
        events.ToTable(table => table.HasComment("操作稽核紀錄"));
    }
}
