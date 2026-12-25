using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

/// <summary>以獨立範圍取得資料庫連線寫入稽核；失敗只記錄，不影響呼叫端。</summary>
internal sealed partial class AuditLog(IServiceScopeFactory scopes, ILogger<AuditLog> logger) : IAuditLog
{
    public async Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken)
    {
        try
        {
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
            database.Add(entry);
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            LogWriteFailed(logger, error, entry.Operation);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not persist audit event for {Operation}.")]
    private static partial void LogWriteFailed(ILogger logger, Exception error, string operation);
}
