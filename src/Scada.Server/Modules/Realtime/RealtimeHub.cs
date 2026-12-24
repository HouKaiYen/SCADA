using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Modules.Realtime;

[Authorize]
internal sealed class RealtimeHub(RealtimeSubscriptions subscriptions, AccountSessions sessions, ScreenPointService screens)
    : Hub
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

    /// <summary>訂閱監控畫面（例如 <c>page:hvac:{頁面識別碼}</c>），取代這條連線前一個訂閱。</summary>
    public async Task SubscribeScreen(string screen)
    {
        if (screen is not { Length: > 0 and <= 256 } || !await SelectAsync(screen, null))
        {
            throw new HubException("Screen subscription denied.");
        }
    }

    public void UnsubscribeScreen() => subscriptions.Select(Context.ConnectionId, null);

    /// <summary>舊入口：訂閱舊版圖控頁，推送沿用 <c>PagePointSamplesChanged</c>。</summary>
    public async Task SubscribePage(string slug)
    {
        if (slug is not { Length: > 0 and <= 64 } || !await SelectAsync(GraphicPageScreenResolver.Screen(slug), slug))
        {
            throw new HubException("Page subscription denied.");
        }
    }

    public void UnsubscribePage() => subscriptions.Select(Context.ConnectionId, null);

    private async Task<bool> SelectAsync(string screen, string? legacyPage) =>
        sessions.IsActive(Context.User)
        && await screens.ResolveAsync(Context.User!, screen, Context.ConnectionAborted) is not null
        && sessions.IsActive(Context.User)
        && subscriptions.Select(Context.ConnectionId, screen, legacyPage);
}
