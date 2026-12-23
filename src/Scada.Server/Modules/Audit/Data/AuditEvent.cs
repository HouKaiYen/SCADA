namespace Scada.Server.Modules.Audit;

internal sealed record AuditEvent(Guid Id, DateTimeOffset OccurredAt, string Actor, string Operation, string? Target,
    int StatusCode, string? SourceIp = null, string? UserAgent = null);
