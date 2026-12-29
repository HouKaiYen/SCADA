using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 各畫面的點位集合快取。設備、頁面或圖控內容儲存後呼叫 <see cref="Invalidate"/>：
/// 清除全部快取並發出 <see cref="Invalidated"/>，即時推送據此通知客戶端重新讀取快照。
/// </summary>
internal sealed class ScreenPointCache : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions());
    private readonly Lock turn = new();
    private int version;

    public event Action? Invalidated;

    public async Task<IReadOnlySet<Guid>?> GetOrCreateAsync(string screen, Func<Task<Guid[]?>> resolve)
    {
        if (cache.TryGetValue(screen, out IReadOnlySet<Guid>? cached))
        {
            return cached;
        }
        int before = Volatile.Read(ref version);
        Guid[]? points = await resolve();
        if (points is null)
        {
            return null;
        }
        HashSet<Guid> set = [.. points];
        // 查詢途中內容已變更：這次結果可能是舊的，不留給後續使用
        lock (turn)
        {
            if (before == version)
            {
                cache.Set(screen, (IReadOnlySet<Guid>)set, TimeSpan.FromMinutes(10));
            }
        }
        return set;
    }

    public void Invalidate()
    {
        lock (turn)
        {
            version++;
            cache.Clear();
        }
        Invalidated?.Invoke();
    }

    public void Dispose() => cache.Dispose();
}
