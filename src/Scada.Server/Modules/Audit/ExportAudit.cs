using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

/// <summary>
/// 寫入匯出的稽核。與 <see cref="AuditLog"/> 不同，寫入失敗要讓呼叫端知道：沒有留下紀錄就不能匯出。
/// </summary>
internal sealed partial class ExportAudit(ScadaDbContext database, ILogger<ExportAudit> logger)
{
    public async Task<bool> TryRecordAsync(AuditEvent entry, CancellationToken token)
    {
        try
        {
            database.Add(entry);
            await database.SaveChangesAsync(token);
            return true;
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            LogRecordFailed(logger, error);
            return false;
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not record an export; the export was refused.")]
    private static partial void LogRecordFailed(ILogger logger, Exception error);
}
