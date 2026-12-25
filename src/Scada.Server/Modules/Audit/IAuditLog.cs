namespace Scada.Server.Modules.Audit;

/// <summary>伺服器自身（非 HTTP 請求）寫入稽核的出口，例如工作階段逾時與重啟。</summary>
internal interface IAuditLog
{
    Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken);
}
