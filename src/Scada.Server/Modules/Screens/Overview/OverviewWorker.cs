using Scada.Server.Modules.Realtime;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Connection = Scada.Server.Modules.Realtime.RealtimeSubscriptions.Connection;

namespace Scada.Server.Modules.Screens.Overview;

/// <summary>
/// 每秒為訂閱監控總覽的連線重算狀態彙總，只有該連線看得到的數字改變時才推送 <c>OverviewChanged</c>；
/// 一秒內的多次變化因此合併為一次。沒有人訂閱時不查詢。
/// </summary>
internal sealed partial class OverviewWorker(IHubContext<RealtimeHub> hub, RealtimeSubscriptions subscriptions,
    AccountSessions sessions, VisitorConnections visitors, IServiceScopeFactory scopes, TimeProvider clock, ILogger<OverviewWorker> logger)
    : BackgroundService
{
    private readonly Dictionary<string, (Connection Connection, string Content)> sent = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await PublishAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogPublishFailed(logger, error);
            }
        }
    }

    internal async Task PublishAsync(CancellationToken stoppingToken)
    {
        KeyValuePair<string, Connection>[] viewers = [.. subscriptions.Connections
            .Where(item => item.Value.Screen == OverviewService.Screen && CanView(item.Value.Principal))];
        foreach (string gone in sent.Keys.Except(viewers.Select(item => item.Key)).ToArray())
        {
            sent.Remove(gone);
        }
        if (viewers.Length == 0)
        {
            return;
        }

        using CancellationTokenSource timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(5));
        CancellationToken token = timeout.Token;
        IReadOnlyCollection<string> dropped = await visitors.EnforceAsync(token);
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        OverviewService overviews = scope.ServiceProvider.GetRequiredService<OverviewService>();
        Overview all = await overviews.SummarizeAsync(token);
        // 每次更新重新查權限，取消權限才會立即生效；同一帳號的多個畫面只查一次
        Dictionary<RoleAccess.ViewerIdentity, (Overview Visible, string Content)> audiences = [];
        foreach ((string id, Connection connection) in viewers.Where(item => !dropped.Contains(item.Key)))
        {
            RoleAccess.ViewerIdentity identity = RoleAccess.IdentityOf(connection.Principal);
            if (!audiences.TryGetValue(identity, out (Overview Visible, string Content) audience))
            {
                Overview shown = await overviews.VisibleToAsync(connection.Principal, all, token);
                audience = (shown, JsonSerializer.Serialize(shown));
                audiences.Add(identity, audience);
            }

            (Overview visible, string content) = audience;
            if (sent.TryGetValue(id, out (Connection Connection, string Content) last) && ReferenceEquals(last.Connection, connection) && last.Content == content)
            {
                continue;
            }
            if (CanView(connection.Principal) && subscriptions.IsCurrent(id, connection))
            {
                await hub.Clients.Client(id).SendAsync("OverviewChanged", visible, token);
                sent[id] = (connection, content);
            }
        }
    }

    private bool CanView(System.Security.Claims.ClaimsPrincipal principal) =>
        VisitorPrincipal.Is(principal) || sessions.CanView(principal);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send the realtime monitoring overview.")]
    private static partial void LogPublishFailed(ILogger logger, Exception error);
}
