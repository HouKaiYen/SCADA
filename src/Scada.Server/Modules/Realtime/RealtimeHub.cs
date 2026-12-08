using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Accounts.Roles;

namespace Scada.Server.Modules.Realtime;

[Authorize]
internal sealed class RealtimeHub(RealtimeSubscriptions subscriptions, AccountSessions sessions,
    RoleAccess access, GraphicsApiService graphics) : Hub
{
    public override Task OnConnectedAsync()
    {
        subscriptions.Add(Context.ConnectionId, Context.User!);
        return base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        subscriptions.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }

    public async Task SubscribePage(string slug)
    {
        CancellationToken token = Context.ConnectionAborted;
        if (slug is not { Length: > 0 and <= 64 } || !sessions.IsActive(Context.User)
            || !await access.CanViewPageAsync(Context.User!, slug, token)
            || await graphics.PagePointsAsync(slug, token) is null
            || !sessions.IsActive(Context.User) || !subscriptions.SelectPage(Context.ConnectionId, slug))
        {
            throw new HubException("Page subscription denied.");
        }
    }

    public void UnsubscribePage()
    {
        subscriptions.SelectPage(Context.ConnectionId, null);
    }
}
