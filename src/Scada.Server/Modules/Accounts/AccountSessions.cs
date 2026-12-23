using System.Collections.Concurrent;
using System.Security.Claims;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts;

/// <summary>
/// 記憶體中的登入工作階段。到期由 <see cref="SweepAsync"/> 掃描（由背景服務每 30 秒呼叫）：
/// MemoryCache 只在被存取時才清理過期項目，無法保證沒有請求時仍寫入逾時紀錄，因此自行掃描並以 TimeProvider 取得時間，單元測試可用假時鐘。
/// </summary>
internal sealed class AccountSessions(TimeProvider clock, IAuditLog audit)
{
    internal const string ClaimType = "scada-session-id";
    internal static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);
    private readonly ConcurrentDictionary<string, Entry> active = new();

    private sealed record Entry(string Username, string? SourceIp, string? UserAgent, DateTimeOffset ExpiresAt);

    public string Create(string username, string? sourceIp, string? userAgent)
    {
        string id = Guid.NewGuid().ToString("N");
        active[id] = new Entry(username, sourceIp, userAgent, clock.GetUtcNow() + Lifetime);
        return id;
    }

    public bool IsActive(ClaimsPrincipal? principal) =>
        principal?.FindFirstValue(ClaimType) is string id && active.TryGetValue(id, out Entry? entry)
        && entry.ExpiresAt > clock.GetUtcNow();

    /// <summary>登出：移除工作階段；稽核由 HTTP 稽核中介層記錄 session.delete。</summary>
    public void Revoke(ClaimsPrincipal principal)
    {
        if (principal.FindFirstValue(ClaimType) is string id)
        {
            active.TryRemove(id, out _);
        }
    }

    /// <summary>伺服器因帳號狀態改變使工作階段失效，移除並以 session.revoke 記錄原因。</summary>
    public async Task RevokeAsync(ClaimsPrincipal principal, string reason, CancellationToken cancellationToken)
    {
        if (principal.FindFirstValue(ClaimType) is string id && active.TryRemove(id, out Entry? entry))
        {
            await audit.WriteAsync(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), entry.Username, "session.revoke", reason,
                StatusCodes.Status200OK, entry.SourceIp, entry.UserAgent), cancellationToken);
        }
    }

    /// <summary>移除已到期的工作階段並寫入 session.expire，時間記為實際到期時間。</summary>
    public async Task SweepAsync(CancellationToken cancellationToken)
    {
        DateTimeOffset now = clock.GetUtcNow();
        foreach ((string id, Entry entry) in active.Where(item => item.Value.ExpiresAt <= now).ToArray())
        {
            if (active.TryRemove(id, out _))
            {
                await audit.WriteAsync(new AuditEvent(Guid.NewGuid(), entry.ExpiresAt, entry.Username, "session.expire", null,
                    StatusCodes.Status200OK, entry.SourceIp, entry.UserAgent), cancellationToken);
            }
        }
    }
}
