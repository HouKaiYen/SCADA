using System.Collections.Concurrent;
using System.Security.Claims;

namespace Scada.Server.Modules.Realtime;

internal sealed class RealtimeSubscriptions
{
    /// <summary>
    /// 一條連線的訂閱狀態。<c>Scoped</c> 表示曾經訂閱過（不再收全域 <c>PointSamplesChanged</c>）；
    /// <c>Screen</c> 為目前訂閱的畫面。
    /// </summary>
    internal sealed record Connection(ClaimsPrincipal Principal, bool Scoped = false, string? Screen = null);

    private readonly ConcurrentDictionary<string, Connection> connections = new();

    public IEnumerable<KeyValuePair<string, Connection>> Connections => connections;

    public void Add(string id, ClaimsPrincipal principal) => connections.TryAdd(id, new Connection(principal));

    public void Remove(string id) => connections.TryRemove(id, out _);

    /// <summary>訂閱一個畫面，取代前一個訂閱；<paramref name="screen"/> 為 null 時取消訂閱。</summary>
    public bool Select(string id, string? screen) =>
        connections.TryGetValue(id, out Connection? current)
        && connections.TryUpdate(id, current with { Scoped = true, Screen = screen }, current);

    public bool IsCurrent(string id, Connection connection) =>
        connections.TryGetValue(id, out Connection? current) && ReferenceEquals(current, connection);

    public void Clear(string id, Connection connection) =>
        connections.TryUpdate(id, connection with { Screen = null }, connection);
}
