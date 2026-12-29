using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Tests.Realtime;

/// <summary>記下推送給每條連線的內容；只接受指定的方法。</summary>
internal sealed class RecordingHub<T>(string expected) : IHubContext<RealtimeHub>, IHubClients
{
    private readonly ConcurrentDictionary<string, ConcurrentQueue<T>> sent = new();

    public void Reset() => sent.Clear();
    public IHubClients Clients => this;
    public IGroupManager Groups => throw new NotSupportedException();

    public T[] For(string id) => sent.TryGetValue(id, out ConcurrentQueue<T>? items) ? [.. items] : [];

    ISingleClientProxy IHubClients.Client(string connectionId) => new Proxy(expected, sent.GetOrAdd(connectionId, _ => new()));
    IClientProxy IHubClients<IClientProxy>.Client(string connectionId) => ((IHubClients)this).Client(connectionId);
    public IClientProxy All => throw new NotSupportedException();
    public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
    IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => throw new NotSupportedException();
    public IClientProxy Group(string groupName) => throw new NotSupportedException();
    public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) =>
        throw new NotSupportedException();
    IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => throw new NotSupportedException();
    public IClientProxy User(string userId) => throw new NotSupportedException();
    public IClientProxy Users(IReadOnlyList<string> userIds) => throw new NotSupportedException();

    private sealed class Proxy(string expected, ConcurrentQueue<T> items) : ISingleClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            Assert.Equal(expected, method);
            items.Enqueue((T)args[0]!);
            return Task.CompletedTask;
        }

        public Task<TResult> InvokeCoreAsync<TResult>(string method, object?[] args, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }
}
