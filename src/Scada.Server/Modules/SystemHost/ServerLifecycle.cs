using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.SystemHost;

/// <summary>
/// 把服務的啟動與停止寫入稽核：區分網頁重新啟動、主機停止（停止服務、關機、右下角圖示）與異常結束。
/// </summary>
internal sealed partial class ServerLifecycle(IServiceScopeFactory scopes, IAuditLog audit, ServerRestart restart,
    TimeProvider clock, ILogger<ServerLifecycle> logger) : IHostedService
{
    private const string Started = "server.start";
    private const string Stopped = "server.stop";
    private const string StoppedForRestart = "server.stop-for-restart";
    private const string AbnormalEnd = "server.abnormal-end";

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        // 上一次啟動後沒有停止紀錄，表示當機、斷電或被強制結束
        if (await LastAsync(cancellationToken) == Started)
        {
            await WriteAsync(AbnormalEnd, "system", cancellationToken);
        }

        await WriteAsync(Started, "system", cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => restart.RequestedBy is { } actor
        ? WriteAsync(StoppedForRestart, actor, cancellationToken)
        // Windows 不提供停止服務的使用者
        : WriteAsync(Stopped, "主機", cancellationToken);

    private async Task<string?> LastAsync(CancellationToken token)
    {
        try
        {
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<ScadaDbContext>().Set<AuditEvent>()
                .Where(item => item.Operation == Started || item.Operation == Stopped || item.Operation == StoppedForRestart)
                .OrderByDescending(item => item.OccurredAt)
                .Select(item => item.Operation)
                .FirstOrDefaultAsync(token);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            // 紀錄讀不到不能讓監控無法啟動
            LogReadFailed(logger, error);
            return null;
        }
    }

    private Task WriteAsync(string operation, string actor, CancellationToken token) => audit.WriteAsync(
        new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), actor, operation, "server", StatusCodes.Status200OK), token);

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法讀取上一次的啟動紀錄")]
    private static partial void LogReadFailed(ILogger logger, Exception error);
}
