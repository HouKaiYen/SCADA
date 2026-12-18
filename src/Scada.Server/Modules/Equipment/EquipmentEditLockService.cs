namespace Scada.Server.Modules.Equipment;

/// <summary>某台設備目前的編輯登記：誰（帳號與瀏覽器分頁代號）持有、何時到期。</summary>
internal sealed record EditLock(Guid EquipmentId, string User, string Client, DateTimeOffset ExpiresAt);

/// <summary>登記結果：Held 表示呼叫者持有；否則 Holder 是目前的持有者。</summary>
internal sealed record EditLockResult(bool Held, EditLock Holder);

/// <summary>
/// 設備編輯登記（軟鎖）：以單一設備為單位，同一時間最多一位持有者。登記放記憶體，
/// 有效期限五分鐘、每次續期重新計算；伺服器重啟後清空，資料仍由修訂號保護。
/// 持有者以帳號加分頁代號辨識，同一帳號的另一個分頁視為他人。
/// </summary>
internal sealed class EquipmentEditLockService(TimeProvider clock)
{
    internal static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    private readonly Dictionary<Guid, EditLock> held = [];
    private readonly Lock gate = new();

    /// <summary>取得或續期；他人持有時回報持有者，不變更。</summary>
    public EditLockResult Claim(Guid equipmentId, string user, string client)
    {
        lock (gate)
        {
            return ClaimLocked(equipmentId, user, client);
        }
    }

    /// <summary>持有者本人釋放；非持有者呼叫不變更。</summary>
    public void Release(Guid equipmentId, string user, string client)
    {
        lock (gate)
        {
            if (Live(equipmentId) is { } current && Same(current, user, client))
            {
                held.Remove(equipmentId);
            }
        }
    }

    /// <summary>強制接手：不論目前持有者是誰，改由呼叫者持有。</summary>
    public EditLockResult TakeOver(Guid equipmentId, string user, string client)
    {
        lock (gate)
        {
            return Grant(equipmentId, user, client);
        }
    }

    /// <summary>目前有效的全部登記。</summary>
    public IReadOnlyList<EditLock> List()
    {
        lock (gate)
        {
            DateTimeOffset now = clock.GetUtcNow();
            return held.Values.Where(item => item.ExpiresAt > now).ToArray();
        }
    }

    /// <summary>寫入前檢查：他人持有時回傳持有者；無人持有時登記為寫入者並回傳 null。</summary>
    public EditLock? GuardWrite(Guid equipmentId, string user, string client)
    {
        lock (gate)
        {
            EditLockResult result = ClaimLocked(equipmentId, user, client);
            return result.Held ? null : result.Holder;
        }
    }

    private EditLockResult ClaimLocked(Guid equipmentId, string user, string client)
    {
        EditLock? current = Live(equipmentId);
        return current is null || Same(current, user, client)
            ? Grant(equipmentId, user, client)
            : new EditLockResult(false, current);
    }

    private EditLockResult Grant(Guid equipmentId, string user, string client)
    {
        EditLock granted = new(equipmentId, user, client, clock.GetUtcNow() + Lifetime);
        held[equipmentId] = granted;
        return new EditLockResult(true, granted);
    }

    private EditLock? Live(Guid equipmentId)
    {
        if (!held.TryGetValue(equipmentId, out EditLock? current))
        {
            return null;
        }
        if (current.ExpiresAt > clock.GetUtcNow())
        {
            return current;
        }
        held.Remove(equipmentId);
        return null;
    }

    private static bool Same(EditLock current, string user, string client) =>
        current.User == user && current.Client == client;
}
