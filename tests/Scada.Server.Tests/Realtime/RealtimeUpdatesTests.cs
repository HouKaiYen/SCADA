using System.Collections.Concurrent;
using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Tests.Realtime;

public sealed class RealtimeUpdatesTests
{
    [Fact]
    public async Task DoesNotBroadcastToUnsubscribedConnections()
    {
        Guid point = Guid.NewGuid();
        CapturingHub hub = new();
        AccountSessions sessions = new(TimeProvider.System, new SilentAudit());
        ServiceCollection services = new();
        services.AddSingleton<IScreenPoints>(new FixedScreenPoints(point));
        await using ServiceProvider provider = services.BuildServiceProvider();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();

        RealtimeSubscriptions subscriptions = new();
        using ScreenPointCache cache = new();
        RealtimeUpdates updates = new(hub, NullLogger<RealtimeUpdates>.Instance, subscriptions, sessions, scopes, cache,
            new VisitorConnections(scopes, subscriptions));

        subscriptions.Add("unsubscribed", SignedIn(sessions, "operator-a"));
        subscriptions.Add("left-screen", SignedIn(sessions, "operator-b"));
        subscriptions.Select("left-screen", "page:hvac:p1");
        subscriptions.Select("left-screen", null);
        subscriptions.Add("subscribed", SignedIn(sessions, "operator-c"));
        subscriptions.Select("subscribed", "page:hvac:p1");

        await updates.PointSamplesChangedAsync([new PointSample(point, DateTime.UtcNow, 42, "good")]);

        Assert.Empty(hub.MethodsFor("unsubscribed"));
        Assert.Empty(hub.MethodsFor("left-screen"));
        Assert.Equal(["ScreenPointSamplesChanged"], hub.MethodsFor("subscribed"));
    }

    private static ClaimsPrincipal SignedIn(AccountSessions sessions, string username) =>
        new(new ClaimsIdentity([
            new Claim(ClaimTypes.Name, username),
            new Claim(AccountSessions.ClaimType, sessions.Create(username, null, null))
        ], "test"));

    private sealed class FixedScreenPoints(Guid point) : IScreenPoints
    {
        public Task<IReadOnlySet<Guid>?> ResolveAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
            Task.FromResult<IReadOnlySet<Guid>?>(new HashSet<Guid>([point]));

        public bool RequiresActiveSession(string screen) => false;
    }

    private sealed class SilentAudit : IAuditLog
    {
        public Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class CapturingHub : IHubContext<RealtimeHub>, IHubClients
    {
        private readonly ConcurrentDictionary<string, ConcurrentQueue<string>> sent = new();

        public IHubClients Clients => this;
        public IGroupManager Groups => throw new NotSupportedException();

        public string[] MethodsFor(string id) => sent.TryGetValue(id, out ConcurrentQueue<string>? items) ? [.. items] : [];

        ISingleClientProxy IHubClients.Client(string connectionId) => new Proxy([connectionId], sent);
        IClientProxy IHubClients<IClientProxy>.Client(string connectionId) => ((IHubClients)this).Client(connectionId);
        IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => new Proxy(connectionIds, sent);
        public IClientProxy All => throw new NotSupportedException();
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
        public IClientProxy Group(string groupName) => throw new NotSupportedException();
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
        IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => throw new NotSupportedException();
        public IClientProxy User(string userId) => throw new NotSupportedException();
        public IClientProxy Users(IReadOnlyList<string> userIds) => throw new NotSupportedException();

        private sealed class Proxy(IReadOnlyList<string> ids, ConcurrentDictionary<string, ConcurrentQueue<string>> sent)
            : ISingleClientProxy
        {
            public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
            {
                foreach (string id in ids)
                {
                    sent.GetOrAdd(id, _ => new()).Enqueue(method);
                }
                return Task.CompletedTask;
            }

            public Task<TResult> InvokeCoreAsync<TResult>(string method, object?[] args, CancellationToken cancellationToken) =>
                throw new NotSupportedException();
        }
    }
}
