namespace Scada.Server.Modules.EditLocks;

/// <summary>可登記編輯的對象種類；不同種類的代號互不干擾。</summary>
internal enum EditLockKind
{
    Equipment,
    GraphicPage,
}

/// <summary>被登記的對象：種類加上該種類內的代號。</summary>
internal sealed record EditLockKey(EditLockKind Kind, string Id)
{
    public static EditLockKey Equipment(Guid equipmentId) => new(EditLockKind.Equipment, equipmentId.ToString());

    public static EditLockKey GraphicPage(string subsystemId, Guid pageId) =>
        new(EditLockKind.GraphicPage, $"{subsystemId}/{pageId}");
}

/// <summary>某個對象目前的編輯登記：誰（帳號與瀏覽器分頁代號）持有、何時到期。</summary>
internal sealed record EditLock(EditLockKey Key, string User, string Client, DateTimeOffset ExpiresAt);

/// <summary>登記結果：Held 表示呼叫者持有；否則 Holder 是目前的持有者。</summary>
internal sealed record EditLockResult(bool Held, EditLock Holder);

/// <summary>
/// 編輯登記（軟鎖）：以單一設備或單一圖控頁面為單位，同一時間最多一位持有者。登記放記憶體，
/// 有效期限五分鐘、每次續期重新計算；伺服器重啟後清空，資料仍由修訂號保護。
/// 持有者以帳號加分頁代號辨識，同一帳號的另一個分頁視為他人。
/// </summary>
internal sealed class EditLockService(TimeProvider clock)
{
    internal static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    private readonly Dictionary<EditLockKey, EditLock> held = [];
    private readonly Lock gate = new();

    /// <summary>取得或續期；他人持有時回報持有者，不變更。</summary>
    public EditLockResult Claim(EditLockKey key, string user, string client)
    {
        lock (gate)
        {
            return ClaimLocked(key, user, client);
        }
    }

    /// <summary>持有者本人釋放；非持有者呼叫不變更。</summary>
    public void Release(EditLockKey key, string user, string client)
    {
        lock (gate)
        {
            if (Live(key) is { } current && Same(current, user, client))
            {
                held.Remove(key);
            }
        }
    }

    /// <summary>強制接手：不論目前持有者是誰，改由呼叫者持有。</summary>
    public EditLockResult TakeOver(EditLockKey key, string user, string client)
    {
        lock (gate)
        {
            return Grant(key, user, client);
        }
    }

    /// <summary>某一種類目前有效的全部登記。</summary>
    public IReadOnlyList<EditLock> List(EditLockKind kind)
    {
        lock (gate)
        {
            DateTimeOffset now = clock.GetUtcNow();
            return held.Values.Where(item => item.Key.Kind == kind && item.ExpiresAt > now).ToArray();
        }
    }

    /// <summary>寫入前檢查：他人持有時回傳持有者；無人持有時登記為寫入者並回傳 null。</summary>
    public EditLock? GuardWrite(EditLockKey key, string user, string client)
    {
        lock (gate)
        {
            EditLockResult result = ClaimLocked(key, user, client);
            return result.Held ? null : result.Holder;
        }
    }

    private EditLockResult ClaimLocked(EditLockKey key, string user, string client)
    {
        EditLock? current = Live(key);
        return current is null || Same(current, user, client)
            ? Grant(key, user, client)
            : new EditLockResult(false, current);
    }

    private EditLockResult Grant(EditLockKey key, string user, string client)
    {
        EditLock granted = new(key, user, client, clock.GetUtcNow() + Lifetime);
        held[key] = granted;
        return new EditLockResult(true, granted);
    }

    private EditLock? Live(EditLockKey key)
    {
        if (!held.TryGetValue(key, out EditLock? current))
        {
            return null;
        }
        if (current.ExpiresAt > clock.GetUtcNow())
        {
            return current;
        }
        held.Remove(key);
        return null;
    }

    private static bool Same(EditLock current, string user, string client) =>
        current.User == user && current.Client == client;
}
