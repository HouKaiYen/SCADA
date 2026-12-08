using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Modules.Audit;

internal sealed record AuditEvent(Guid Id, DateTimeOffset OccurredAt, string Actor, string Operation, string? Target,
    int StatusCode)
{
    public static void Configure(ModelBuilder model) => model.Entity<AuditEvent>(events =>
    {
        events.ToTable("scada_audit_events");
        events.HasKey(item => item.Id);
        events.HasIndex(item => item.OccurredAt);
    });
}
