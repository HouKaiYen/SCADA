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
    }
}
