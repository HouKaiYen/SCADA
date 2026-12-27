using System.Collections.Concurrent;

namespace Scada.Server.Modules.Cameras.Streaming;

/// <summary>儲存前的短效預覽；只在記憶體，逾時或關閉後移除。</summary>
internal sealed class CameraPreviews(TimeProvider clock)
{
    private const int MaxActive = 4;
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(2);
    private readonly ConcurrentDictionary<Guid, (string Address, DateTimeOffset Until)> active = new();
    private readonly Lock gate = new();

    /// <summary>同時預覽已達上限時回傳 null。</summary>
    public Guid? Open(string address)
    {
        lock (gate)
        {
            if (Current().Count() >= MaxActive)
            {
                return null;
            }

            Guid id = Guid.NewGuid();
            active[id] = (address, clock.GetUtcNow() + Lifetime);
            return id;
        }
    }

    public bool IsOpen(Guid id) => active.TryGetValue(id, out (string Address, DateTimeOffset Until) preview) && preview.Until > clock.GetUtcNow();

    public bool Close(Guid id) => active.TryRemove(id, out _);

    /// <summary>尚未逾時的預覽；逾時的同時移除。</summary>
    public IEnumerable<(Guid Id, string Address)> Current()
    {
        foreach ((Guid id, (string address, DateTimeOffset until)) in active)
        {
            if (until > clock.GetUtcNow())
            {
                yield return (id, address);
            }
            else
            {
                active.TryRemove(id, out _);
            }
        }
    }
}
