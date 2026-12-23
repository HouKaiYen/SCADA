using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Screens;
using Connection = Scada.Server.Modules.Realtime.RealtimeSubscriptions.Connection;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 即時推送：訂閱畫面的連線只收該畫面且有權查看的點位變化（<c>ScreenPointSamplesChanged</c>，
/// 舊入口為 <c>PagePointSamplesChanged</c>）；從未訂閱的舊連線收全域 <c>PointSamplesChanged</c>。
/// 畫面內容變更或推送失敗時送 <c>ScreenSnapshotRequired</c>（舊入口為 <c>PageSnapshotRequired</c>）。
/// </summary>
internal sealed partial class RealtimeUpdates : IRealtimeUpdates
{
    private static readonly ParallelOptions PublicationLimit = new() { MaxDegreeOfParallelism = 8 };

    private readonly IHubContext<RealtimeHub> hub;
    private readonly ILogger<RealtimeUpdates> logger;
    private readonly RealtimeSubscriptions subscriptions;
    private readonly AccountSessions sessions;
    private readonly IServiceScopeFactory scopes;

    public RealtimeUpdates(IHubContext<RealtimeHub> hub, ILogger<RealtimeUpdates> logger,
        RealtimeSubscriptions subscriptions, AccountSessions sessions, IServiceScopeFactory scopes, ScreenPointCache cache)
    {
        this.hub = hub;
        this.logger = logger;
        this.subscriptions = subscriptions;
        this.sessions = sessions;
        this.scopes = scopes;
        cache.Invalidated += () => _ = ScreenContentChangedAsync();
    }

    public async Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples)
    {
        KeyValuePair<string, Connection>[] connections = subscriptions.Connections.ToArray();
        string[] legacy = connections.Where(item => !item.Value.Scoped).Select(item => item.Key).ToArray();
        await Task.WhenAll(
            NotifyAsync("PointSamplesChanged", hub.Clients.Clients(legacy)),
            Parallel.ForEachAsync(connections.Where(item => item.Value.Screen is not null), PublicationLimit,
                (item, _) => new ValueTask(PublishAsync(item.Key, item.Value, samples))));
    }

    public Task AlarmsChangedAsync() => NotifyAsync("AlarmsChanged");

    private Task ScreenContentChangedAsync() =>
        Task.WhenAll(subscriptions.Connections.Where(item => item.Value.Screen is not null)
            .Select(item => SnapshotRequiredAsync(item.Key, item.Value)));

    private async Task PublishAsync(string id, Connection connection, IReadOnlyList<PointSample> samples)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            CancellationToken token = timeout.Token;
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            ScreenPointService screens = scope.ServiceProvider.GetRequiredService<ScreenPointService>();
            IReadOnlySet<Guid>? points = sessions.IsActive(connection.Principal)
                ? await screens.ResolveAsync(connection.Principal, connection.Screen!, token)
                : null;
            if (points is null)
            {
                subscriptions.Clear(id, connection);
                return;
            }

            PointSample[] changes = samples.Where(sample => points.Contains(sample.PointId)).ToArray();
            if (changes.Length != 0 && sessions.IsActive(connection.Principal) && subscriptions.IsCurrent(id, connection))
            {
                var rows = changes.Select(sample => new { sample.PointId, sample.Value, sample.Quality, sample.SampledAt, sample.Version });
                await (connection.LegacyPage is { } page
                    ? hub.Clients.Client(id).SendAsync("PagePointSamplesChanged", new { page, changes = rows }, token)
                    : hub.Clients.Client(id).SendAsync("ScreenPointSamplesChanged", new { screen = connection.Screen, changes = rows }, token));
            }
        }
        catch (Exception error)
        {
            LogScreenUpdateFailed(logger, error);
            await SnapshotRequiredAsync(id, connection);
        }
    }

    private async Task SnapshotRequiredAsync(string id, Connection connection)
    {
        if (!sessions.IsActive(connection.Principal) || !subscriptions.IsCurrent(id, connection))
        {
            return;
        }
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            await (connection.LegacyPage is null
                ? hub.Clients.Client(id).SendAsync("ScreenSnapshotRequired", new { screen = connection.Screen }, timeout.Token)
                : hub.Clients.Client(id).SendAsync("PageSnapshotRequired", timeout.Token));
        }
        catch (Exception error)
        {
            LogUpdateFailed(logger, error);
        }
    }

    private async Task NotifyAsync(string notification, IClientProxy? clients = null)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            await (clients ?? hub.Clients.All).SendAsync(notification, timeout.Token);
        }
        catch (Exception error)
        {
            LogUpdateFailed(logger, error);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send a realtime screen update.")]
    private static partial void LogScreenUpdateFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send a realtime SCADA update.")]
    private static partial void LogUpdateFailed(ILogger logger, Exception error);
}
