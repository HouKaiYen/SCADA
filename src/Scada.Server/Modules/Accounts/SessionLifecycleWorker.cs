using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts;

/// <summary>
/// 伺服器啟動時記錄 session.reset（記憶體中的工作階段已全部失效），之後每 30 秒掃描逾時的工作階段，
/// 並結束帳號已不存在的僅供查看畫面（它們不再送出請求，不會經過 Cookie 的帳號檢查）。
/// </summary>
internal sealed class SessionLifecycleWorker(AccountSessions sessions, IAuditLog audit, IServiceScopeFactory scopes,
    TimeProvider clock) : BackgroundService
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
            await RevokeRemovedAccountsAsync(stoppingToken);
        }
    }

    private async Task RevokeRemovedAccountsAsync(CancellationToken token)
    {
        IReadOnlyList<string> names = sessions.ViewOnlyAccounts();
        if (names.Count == 0)
        {
            return;
        }
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        IAccountStore accounts = scope.ServiceProvider.GetRequiredService<IAccountStore>();
        foreach (string name in names)
        {
            if (await accounts.FindAsync(name, token) is null)
            {
                await sessions.RevokeAccountAsync(name, "account-removed", token);
            }
        }
    }
}
