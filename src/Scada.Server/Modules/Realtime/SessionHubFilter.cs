using System.Reflection;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Realtime;

/// <summary>即時介面方法的授權與 HTTP 端點同一規則：僅供查看的工作階段只能呼叫有標示的方法。</summary>
internal sealed class SessionHubFilter(AccountSessions sessions) : IHubFilter
{
    public ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocationContext,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        SessionState state = sessions.StateOf(invocationContext.Context.User);
        if (state == SessionState.Ended || (state == SessionState.ViewOnly
            && !invocationContext.HubMethod.IsDefined(typeof(AllowViewingAttribute))))
        {
            throw new HubException(AccountsModule.SessionExpiredCode);
        }
        return next(invocationContext);
    }
}
