using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Screens;
using Connection = Scada.Server.Modules.Realtime.RealtimeSubscriptions.Connection;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 即時推送：訂閱畫面的連線只收該畫面且有權查看的點位變化（<c>ScreenPointSamplesChanged</c>，
/// 舊入口為 <c>PagePointSamplesChanged</c>）；從未訂閱的舊連線收全域 <c>PointSamplesChanged</c>。
/// 畫面內容變更或推送失敗時送 <c>ScreenSnapshotRequired</c>（舊入口為 <c>PageSnapshotRequired</c>）。
/// 警報事件（<c>AlarmEvent</c>）與訂閱的畫面無關，送給所有可查看該警報所在頁面的連線。
/// </summary>
internal sealed partial class RealtimeUpdates : IRealtimeUpdates
{
    private static readonly ParallelOptions PublicationLimit = new() { MaxDegreeOfParallelism = 8 };

    private readonly IHubContext<RealtimeHub> hub;
    private readonly ILogger<RealtimeUpdates> logger;
    private readonly RealtimeSubscriptions subscriptions;
    private readonly AccountSessions sessions;
    private readonly IServiceScopeFactory scopes;
    private readonly VisitorConnections visitors;

    public RealtimeUpdates(IHubContext<RealtimeHub> hub, ILogger<RealtimeUpdates> logger,
        RealtimeSubscriptions subscriptions, AccountSessions sessions, IServiceScopeFactory scopes, ScreenPointCache cache,
        VisitorConnections visitors)
    {
        this.visitors = visitors;
        this.hub = hub;
        this.logger = logger;
        this.subscriptions = subscriptions;
        this.sessions = sessions;
        this.scopes = scopes;
        cache.Invalidated += () => _ = ScreenContentChangedAsync();
    }

    public async Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples)
    {
        // 每次推送前重新判斷訪客；不再符合者已中斷並移除訂閱
        await DropVisitorsAsync();
        KeyValuePair<string, Connection>[] connections = subscriptions.Connections.ToArray();
        // 訪客不收全域通知
        string[] legacy = connections.Where(item => !item.Value.Scoped && !VisitorPrincipal.Is(item.Value.Principal))
            .Select(item => item.Key).ToArray();
        await Task.WhenAll(
            NotifyAsync("PointSamplesChanged", hub.Clients.Clients(legacy)),
            Parallel.ForEachAsync(connections.Where(item => item.Value.Screen is not null), PublicationLimit,
                (item, _) => new ValueTask(PublishAsync(item.Key, item.Value, samples))));
    }

    public Task AlarmsChangedAsync() => NotifyAllAsync("AlarmsChanged");

    public Task AlarmsAcknowledgedAsync() => NotifyAllAsync("AlarmsAcknowledged");

    public Task AlarmReactionsChangedAsync() => NotifyAllAsync("AlarmReactionsChanged");

    public Task AlarmGroupsChangedAsync() => NotifyAllAsync("AlarmGroupsChanged");

    public void DisconnectVisitors() => visitors.DisconnectAll();

    public async Task AlarmEventsAsync(IReadOnlyList<AlarmPush> events)
    {
        if (events.Count == 0)
        {
            return;
        }
        IReadOnlyList<AlarmPush> urgent = AlarmPush.MostUrgent(events);
        await DropVisitorsAsync();
        await Parallel.ForEachAsync(subscriptions.Connections.ToArray(), PublicationLimit,
            (item, _) => new ValueTask(PublishAlarmsAsync(item.Key, item.Value.Principal, urgent)));
    }

    private async Task<IReadOnlyCollection<string>> DropVisitorsAsync()
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            return await visitors.EnforceAsync(timeout.Token);
        }
        catch (Exception error)
        {
            // 無法確認時視為不再符合
            LogUpdateFailed(logger, error);
            return visitors.DisconnectAll();
        }
    }

    private async Task NotifyAllAsync(string notification)
    {
        IReadOnlyCollection<string> dropped = await DropVisitorsAsync();
        await NotifyAsync(notification, hub.Clients.AllExcept(dropped));
    }

    private async Task PublishAlarmsAsync(string id, ClaimsPrincipal principal, IReadOnlyList<AlarmPush> events)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            CancellationToken token = timeout.Token;
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            RoleAccess access = scope.ServiceProvider.GetRequiredService<RoleAccess>();
            foreach (AlarmPush alarm in events)
            {
                if (CanView(principal) && await CanViewAsync(access, principal, alarm, token))
                {
                    // 訪客看不到帳號與連動規則
                    AlarmPush shown = VisitorPrincipal.Is(principal) ? alarm with { AcknowledgedBy = null, Rule = null } : alarm;
                    await hub.Clients.Client(id).SendAsync("AlarmEvent", shown, token);
                }
            }
        }
        catch (Exception error)
        {
            // 客戶端重新連線後以即時警報 API 取得完整清單
            LogUpdateFailed(logger, error);
        }
    }

    /// <summary>
    /// 頁面的可見性由所屬子系統決定；沒有所在頁面的警報依子系統查看權。
    /// 群組警報另送給看得到任一成員子系統的帳號，訪客除外（與警報清單同一規則）。
    /// </summary>
    private static async Task<bool> CanViewAsync(RoleAccess access, ClaimsPrincipal principal, AlarmPush alarm,
        CancellationToken token)
    {
        if (alarm.PageId is Guid page
            ? await access.CanViewPageAsync(principal, RoleAccess.Slug(alarm.SubsystemId, page), token)
            : await access.CanOnSubsystemAsync(principal, alarm.SubsystemId, RoleActions.View, token))
        {
            return true;
        }

        if (!VisitorPrincipal.Is(principal))
        {
            foreach (string subsystem in alarm.MemberSubsystems)
            {
                if (await access.CanOnSubsystemAsync(principal, subsystem, RoleActions.View, token))
                {
                    return true;
                }
            }
        }

        return false;
    }

    private async Task ScreenContentChangedAsync()
    {
        await DropVisitorsAsync();
        await Task.WhenAll(subscriptions.Connections.Where(item => item.Value.Screen is not null)
            .Select(item => SnapshotRequiredAsync(item.Key, item.Value)));
    }

    private async Task PublishAsync(string id, Connection connection, IReadOnlyList<PointSample> samples)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            CancellationToken token = timeout.Token;
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            ScreenPointService screens = scope.ServiceProvider.GetRequiredService<ScreenPointService>();
            IReadOnlySet<Guid>? points = CanView(connection.Principal)
                ? await screens.ResolveAsync(connection.Principal, connection.Screen!, token)
                : null;
            if (points is null)
            {
                subscriptions.Clear(id, connection);
                return;
            }

            PointSample[] changes = samples.Where(sample => points.Contains(sample.PointId)).ToArray();
            if (changes.Length != 0 && CanView(connection.Principal) && subscriptions.IsCurrent(id, connection))
            {
                var rows = changes.Select(sample => new { sample.PointId, sample.Value, sample.Quality, sample.SampledAt, sample.Version, sample.Bits });
                await hub.Clients.Client(id).SendAsync("ScreenPointSamplesChanged", new { screen = connection.Screen, changes = rows }, token);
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
        if (!CanView(connection.Principal) || !subscriptions.IsCurrent(id, connection))
        {
            return;
        }
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(2));
            await hub.Clients.Client(id).SendAsync("ScreenSnapshotRequired", new { screen = connection.Screen }, timeout.Token);
        }
        catch (Exception error)
        {
            LogUpdateFailed(logger, error);
        }
    }

    /// <summary>訪客是否仍符合條件由 <see cref="DropVisitorsAsync"/> 與各次的查看權判斷。</summary>
    private bool CanView(ClaimsPrincipal principal) => VisitorPrincipal.Is(principal) || sessions.CanView(principal);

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
