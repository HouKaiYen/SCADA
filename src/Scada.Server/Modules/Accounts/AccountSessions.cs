using System.Globalization;
using System.Security.Claims;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts;

/// <summary>工作階段目前能做什麼。</summary>
internal enum SessionState
{
    /// <summary>不存在或已結束。</summary>
    Ended,
    /// <summary>登入有效期間內。</summary>
    Active,
    /// <summary>登入已到期，但畫面仍開著：只能查看。</summary>
    ViewOnly,
}

/// <summary>
/// 記憶體中的登入工作階段，期限固定不延長。到期時仍有即時連線（或中斷未超過 <see cref="ReconnectWindow"/>）者轉為僅供查看，
/// 最後一條連線中斷超過該時間即結束。到期由 <see cref="SweepAsync"/> 掃描（由背景服務每 30 秒呼叫）：
/// MemoryCache 只在被存取時才清理過期項目，無法保證沒有請求時仍寫入逾時紀錄，因此自行掃描並以 TimeProvider 取得時間，單元測試可用假時鐘。
/// </summary>
internal sealed class AccountSessions(TimeProvider clock, IAuditLog audit, TimeSpan? lifetime = null)
{
    internal const string ClaimType = "scada-session-id";
    /// <summary>登入期限的時間點，寫在簽章過的 Cookie 內：工作階段移除後仍能分辨「到期」與其他原因。</summary>
    internal const string ExpiryClaimType = "scada-session-expires";
    internal static readonly TimeSpan MaximumLifetime = TimeSpan.FromHours(8);
    internal static readonly TimeSpan ReconnectWindow = TimeSpan.FromMinutes(10);

    private readonly TimeSpan lifetime = lifetime ?? MaximumLifetime;
    private readonly Lock gate = new();
    private readonly Dictionary<string, Entry> sessions = [];

    private sealed class Entry(string username, string? sourceIp, string? userAgent, DateTimeOffset expiresAt)
    {
        public string Username => username;
        public string? SourceIp => sourceIp;
        public string? UserAgent => userAgent;
        public DateTimeOffset ExpiresAt => expiresAt;
        public Dictionary<string, Action> Connections { get; } = [];
        public DateTimeOffset? DisconnectedAt { get; set; }
        public bool ExpiryRecorded { get; set; }
    }

    /// <summary>設定值（秒）只能縮短期限；沒有設定或超出 1 秒到 8 小時時用 8 小時。</summary>
    public static TimeSpan LifetimeFrom(string? seconds) =>
        int.TryParse(seconds, NumberStyles.None, CultureInfo.InvariantCulture, out int value)
        && value > 0 && value <= MaximumLifetime.TotalSeconds ? TimeSpan.FromSeconds(value) : MaximumLifetime;

    public string Create(string username, string? sourceIp, string? userAgent)
    {
        string id = Guid.NewGuid().ToString("N");
        lock (gate)
        {
            sessions[id] = new Entry(username, sourceIp, userAgent, clock.GetUtcNow() + lifetime);
        }
        return id;
    }

    public Claim ExpiryClaim() => new(ExpiryClaimType,
        (clock.GetUtcNow() + lifetime).ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture));

    /// <summary>這個身分的登入期限已過（不論工作階段是否還在）。</summary>
    public bool IsPastExpiry(ClaimsPrincipal principal) =>
        long.TryParse(principal.FindFirstValue(ExpiryClaimType), NumberStyles.None, CultureInfo.InvariantCulture, out long value)
        && value <= clock.GetUtcNow().ToUnixTimeMilliseconds();

    public SessionState StateOf(ClaimsPrincipal? principal)
    {
        lock (gate)
        {
            return Find(principal) is { } entry ? StateOf(entry) : SessionState.Ended;
        }
    }

    /// <summary>登入有效期間內：控制、設定與工程資料都要求這個。</summary>
    public bool IsActive(ClaimsPrincipal? principal) => StateOf(principal) == SessionState.Active;

    /// <summary>有效或僅供查看：可繼續接收該帳號可查看的資料。</summary>
    public bool CanView(ClaimsPrincipal? principal) => StateOf(principal) != SessionState.Ended;

    /// <summary>距離登入到期還有多久；已到期或不存在時為零。</summary>
    public TimeSpan Remaining(ClaimsPrincipal principal)
    {
        lock (gate)
        {
            return Find(principal) is { } entry && entry.ExpiresAt > clock.GetUtcNow()
                ? entry.ExpiresAt - clock.GetUtcNow() : TimeSpan.Zero;
        }
    }

    /// <summary>記錄一條即時連線；工作階段已結束時回傳 false。結束時以 <paramref name="close"/> 中斷連線。</summary>
    public bool Connect(ClaimsPrincipal? principal, string connectionId, Action close)
    {
        lock (gate)
        {
            if (Find(principal) is not { } entry || StateOf(entry) == SessionState.Ended)
            {
                return false;
            }
            entry.Connections[connectionId] = close;
            return true;
        }
    }

    public void Disconnect(ClaimsPrincipal? principal, string connectionId)
    {
        lock (gate)
        {
            if (Find(principal) is { } entry && entry.Connections.Remove(connectionId) && entry.Connections.Count == 0)
            {
                entry.DisconnectedAt = clock.GetUtcNow();
            }
        }
    }

    /// <summary>
    /// 立即結束工作階段並中斷其即時連線。<paramref name="reason"/> 有值代表伺服器因帳號狀態改變而撤銷，記 session.revoke；
    /// 登出與重新登入傳 null（登出由 HTTP 稽核中介層記錄 session.delete）。
    /// </summary>
    public Task EndAsync(ClaimsPrincipal principal, string? reason, CancellationToken cancellationToken) =>
        principal.FindFirstValue(ClaimType) is string id
            ? RemoveAsync([id], reason, cancellationToken) : Task.CompletedTask;

    /// <summary>帳號密碼更換、停用或刪除時，結束它的工作階段；<paramref name="keep"/> 的工作階段保留。</summary>
    public Task RevokeAccountAsync(string username, string reason, CancellationToken cancellationToken,
        ClaimsPrincipal? keep = null)
    {
        string? kept = keep?.FindFirstValue(ClaimType);
        string[] ids;
        lock (gate)
        {
            ids = [.. sessions.Where(item => item.Value.Username == username && item.Key != kept).Select(item => item.Key)];
        }
        return RemoveAsync(ids, reason, cancellationToken);
    }

    /// <summary>目前有僅供查看工作階段的帳號；這些畫面不再送出請求，帳號是否仍存在要另行確認。</summary>
    public IReadOnlyList<string> ViewOnlyAccounts()
    {
        lock (gate)
        {
            return [.. sessions.Values.Where(entry => StateOf(entry) == SessionState.ViewOnly)
                .Select(entry => entry.Username).Distinct()];
        }
    }

    /// <summary>登入到期的工作階段寫一次 session.expire（時間記為實際到期時間），不能再查看的移除。</summary>
    public async Task SweepAsync(CancellationToken cancellationToken)
    {
        List<AuditEvent> events = [];
        lock (gate)
        {
            foreach ((string id, Entry entry) in sessions.ToArray())
            {
                RecordExpiry(entry, events);
                if (StateOf(entry) == SessionState.Ended)
                {
                    sessions.Remove(id);
                }
            }
        }
        await WriteAsync(events, cancellationToken);
    }

    private async Task RemoveAsync(IReadOnlyList<string> ids, string? reason, CancellationToken cancellationToken)
    {
        List<AuditEvent> events = [];
        List<Action> connections = [];
        lock (gate)
        {
            foreach (string id in ids)
            {
                if (!sessions.Remove(id, out Entry? entry))
                {
                    continue;
                }
                RecordExpiry(entry, events);
                if (reason is not null)
                {
                    events.Add(Event(entry, clock.GetUtcNow(), "session.revoke", reason));
                }
                connections.AddRange(entry.Connections.Values);
            }
        }
        connections.ForEach(close => close());
        await WriteAsync(events, cancellationToken);
    }

    private void RecordExpiry(Entry entry, List<AuditEvent> events)
    {
        if (!entry.ExpiryRecorded && entry.ExpiresAt <= clock.GetUtcNow())
        {
            entry.ExpiryRecorded = true;
            events.Add(Event(entry, entry.ExpiresAt, "session.expire", null));
        }
    }

    private async Task WriteAsync(List<AuditEvent> events, CancellationToken cancellationToken)
    {
        foreach (AuditEvent item in events)
        {
            await audit.WriteAsync(item, cancellationToken);
        }
    }

    private static AuditEvent Event(Entry entry, DateTimeOffset at, string operation, string? target) =>
        new(Guid.NewGuid(), at, entry.Username, operation, target, StatusCodes.Status200OK, entry.SourceIp, entry.UserAgent);

    private Entry? Find(ClaimsPrincipal? principal) =>
        principal?.FindFirstValue(ClaimType) is string id ? sessions.GetValueOrDefault(id) : null;

    private SessionState StateOf(Entry entry)
    {
        DateTimeOffset now = clock.GetUtcNow();
        if (entry.ExpiresAt > now)
        {
            return SessionState.Active;
        }
        // 到期時沒有畫面開著（從未連線，或中斷已超過寬限時間）就直接結束。
        return entry.Connections.Count > 0 || now - entry.DisconnectedAt <= ReconnectWindow
            ? SessionState.ViewOnly : SessionState.Ended;
    }
}
