using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Modules.Realtime;

[Authorize]
[AllowViewing]
[AllowVisitor]
internal sealed class RealtimeHub(RealtimeSubscriptions subscriptions, AccountSessions sessions, ScreenPointService screens,
    VisitorConnections visitors) : Hub
{
    public override Task OnConnectedAsync()
    {
        HubCallerContext caller = Context;
        bool accepted = VisitorPrincipal.Is(caller.User)
            ? visitors.TryAdd(caller.ConnectionId, caller.User!, caller.Abort)
            : sessions.Connect(caller.User, caller.ConnectionId, caller.Abort);
        if (!accepted)
        {
            caller.Abort();
            return Task.CompletedTask;
        }
        subscriptions.Add(Context.ConnectionId, Context.User!);
        return base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        subscriptions.Remove(Context.ConnectionId);
        sessions.Disconnect(Context.User, Context.ConnectionId);
        visitors.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }

    /// <summary>訂閱監控畫面（例如 <c>page:hvac:{頁面識別碼}</c>），取代這條連線前一個訂閱。</summary>
    [AllowViewing]
    [AllowVisitor]
    public async Task SubscribeScreen(string screen)
    {
        if (screen is not { Length: > 0 and <= 256 } || !await SelectAsync(screen))
        {
            throw new HubException("Screen subscription denied.");
        }
    }

    [AllowViewing]
    [AllowVisitor]
    public void UnsubscribeScreen() => subscriptions.Select(Context.ConnectionId, null);

    private async Task<bool> SelectAsync(string screen) =>
        MayWatch(screen)
        && await screens.ResolveAsync(Context.User!, screen, Context.ConnectionAborted) is not null
        && MayWatch(screen)
        && subscriptions.Select(Context.ConnectionId, screen);

    /// <summary>工程診斷只接受登入有效期間內的連線。</summary>
    private bool MayWatch(string screen) =>
        DiagnosticScreen.IsDiagnostic(screen) ? sessions.IsActive(Context.User)
            : VisitorPrincipal.Is(Context.User) || sessions.CanView(Context.User);
}
