using System.Collections.Concurrent;
using Scada.Server.Deployment;
using System.Security.Claims;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 訪客的即時連線：限制數量（未登入的人不能耗盡資源），並在不再符合訪客條件時中斷。
/// </summary>
internal sealed class VisitorConnections(IServiceScopeFactory scopes, RealtimeSubscriptions subscriptions)
{
    internal const int Limit = 100;
    internal const int LimitPerSource = 20;
    /// <summary>對外入口的總數另外限制，外部訪客不會占滿現場螢幕的名額。</summary>
    internal const int LimitExternal = 50;

    private sealed record Visitor(ClaimsPrincipal Principal, RequestSource Source, Action Close);

    private readonly ConcurrentDictionary<string, Visitor> connections = new();
    private readonly Lock gate = new();

    public bool TryAdd(string id, ClaimsPrincipal principal, Action close)
    {
        if (VisitorPrincipal.SourceOf(principal) is not { } source)
        {
            return false;
        }
        lock (gate)
        {
            if (connections.Count >= Limit || connections.Values.Count(item => item.Source == source) >= LimitPerSource
                || (source.External && connections.Values.Count(item => item.Source.External) >= LimitExternal))
            {
                return false;
            }
            connections[id] = new(principal, source, close);
            return true;
        }
    }

    public void Remove(string id) => connections.TryRemove(id, out _);

    public IReadOnlyCollection<string> DisconnectAll() => Disconnect([.. connections]);

    /// <summary>依目前的設定重新判斷，中斷不再符合者；回傳被中斷的連線。</summary>
    public async Task<IReadOnlyCollection<string>> EnforceAsync(CancellationToken token)
    {
        KeyValuePair<string, Visitor>[] current = [.. connections];
        if (current.Length == 0)
        {
            return [];
        }

        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        RoleAccess access = scope.ServiceProvider.GetRequiredService<RoleAccess>();
        List<KeyValuePair<string, Visitor>> denied = [];
        foreach (IGrouping<RequestSource, KeyValuePair<string, Visitor>> source in current.GroupBy(item => item.Value.Source))
        {
            if ((await access.PublicSubsystemsAsync(source.Key, token)).Length == 0)
            {
                denied.AddRange(source);
            }
        }
        return Disconnect(denied);
    }

    private string[] Disconnect(IReadOnlyList<KeyValuePair<string, Visitor>> items)
    {
        foreach ((string id, Visitor visitor) in items)
        {
            // 先移除訂閱：中斷完成前的推送不再包含這條連線
            subscriptions.Remove(id);
            connections.TryRemove(id, out _);
            visitor.Close();
        }
        return [.. items.Select(item => item.Key)];
    }
}
