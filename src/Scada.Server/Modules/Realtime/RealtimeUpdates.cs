using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Realtime;

internal sealed partial class RealtimeUpdates(IHubContext<RealtimeHub> hub, ILogger<RealtimeUpdates> logger,
    RealtimeSubscriptions subscriptions, AccountSessions sessions, IServiceScopeFactory scopes)
    : IRealtimeUpdates
{
    public async Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples)
    {
        KeyValuePair<string, RealtimeSubscriptions.Connection>[] connections = subscriptions.Connections.ToArray();
        string[] legacy = connections.Where(item => !item.Value.Scoped).Select(item => item.Key).ToArray();
        await Task.WhenAll(
            NotifyAsync("PointSamplesChanged", hub.Clients.Clients(legacy)),
            PublishPageUpdatesAsync(connections.Where(item => item.Value.Page is not null), samples));
    }

    public Task AlarmsChangedAsync() => NotifyAsync("AlarmsChanged");

    private static readonly ParallelOptions PublicationLimit = new() { MaxDegreeOfParallelism = 8 };

    private Task PublishPageUpdatesAsync(IEnumerable<KeyValuePair<string, RealtimeSubscriptions.Connection>> connections,
        IReadOnlyList<PointSample> samples)
    {
        return Parallel.ForEachAsync(connections, PublicationLimit,
            (item, _) => new ValueTask(PublishPageUpdateAsync(item.Key, item.Value, samples)));
    }

    private async Task PublishPageUpdateAsync(string id, RealtimeSubscriptions.Connection connection,
        IReadOnlyList<PointSample> samples)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            CancellationToken token = timeout.Token;
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            RoleAccess access = scope.ServiceProvider.GetRequiredService<RoleAccess>();
            GraphicsApiService graphics = scope.ServiceProvider.GetRequiredService<GraphicsApiService>();
            string page = connection.Page!;
            if (!sessions.IsActive(connection.Principal) || !await access.CanViewPageAsync(connection.Principal, page, token))
            {
                subscriptions.ClearPage(id, connection);
                return;
            }

            Guid[]? points = await graphics.PagePointsAsync(page, token);
            if (points is null)
            {
                subscriptions.ClearPage(id, connection);
                return;
            }

            HashSet<Guid> included = points.ToHashSet();
            PointSample[] changes = samples.Where(sample => included.Contains(sample.PointId)).ToArray();
            if (changes.Length != 0 && sessions.IsActive(connection.Principal) && subscriptions.IsCurrent(id, connection))
            {
                await hub.Clients.Client(id).SendAsync("PagePointSamplesChanged", new
                {
                    page,
                    changes = changes.Select(sample => new { sample.PointId, sample.Value, sample.Quality, sample.SampledAt, sample.Version })
                }, token);
            }
        }
        catch (Exception error)
        {
            LogPageUpdateFailed(logger, error);
            if (sessions.IsActive(connection.Principal) && subscriptions.IsCurrent(id, connection))
            {
                await NotifyAsync("PageSnapshotRequired", hub.Clients.Client(id));
            }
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send a realtime page update.")]
    private static partial void LogPageUpdateFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send a realtime SCADA update.")]
    private static partial void LogUpdateFailed(ILogger logger, Exception error);
}
