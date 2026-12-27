using Microsoft.Extensions.Caching.Memory;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 各畫面的點位集合快取。設備、頁面或圖控內容儲存後呼叫 <see cref="Invalidate"/>：
/// 清除全部快取並發出 <see cref="Invalidated"/>，即時推送據此通知客戶端重新讀取快照。
/// </summary>
internal sealed class ScreenPointCache : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions());

    public event Action? Invalidated;

    public async Task<IReadOnlySet<Guid>?> GetOrCreateAsync(string screen, Func<Task<Guid[]?>> resolve)
    {
        if (cache.TryGetValue(screen, out IReadOnlySet<Guid>? cached))
        {
            return cached;
        }
        Guid[]? points = await resolve();
        if (points is null)
        {
            return null;
        }
        HashSet<Guid> set = [.. points];
        cache.Set(screen, (IReadOnlySet<Guid>)set, TimeSpan.FromMinutes(10));
        return set;
    }

    public void Invalidate()
    {
        cache.Clear();
        Invalidated?.Invoke();
    }

    public void Dispose() => cache.Dispose();
}
