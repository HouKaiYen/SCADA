using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts;

/// <summary>伺服器啟動時記錄 session.reset（記憶體中的工作階段已全部失效），之後每 30 秒掃描逾時的工作階段。</summary>
internal sealed class SessionLifecycleWorker(AccountSessions sessions, IAuditLog audit, TimeProvider clock) : BackgroundService
{
    internal static readonly TimeSpan ScanInterval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await audit.WriteAsync(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), "system", "session.reset", null,
            StatusCodes.Status200OK), stoppingToken);
        using PeriodicTimer timer = new(ScanInterval, clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await sessions.SweepAsync(stoppingToken);
        }
    }
}
