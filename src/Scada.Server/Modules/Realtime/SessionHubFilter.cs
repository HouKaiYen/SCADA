using System.Reflection;
using Microsoft.AspNetCore.SignalR;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Visitors;

namespace Scada.Server.Modules.Realtime;

/// <summary>即時介面方法的授權與 HTTP 端點同一規則：僅供查看的工作階段與訪客只能呼叫各自有標示的方法。</summary>
internal sealed class SessionHubFilter(AccountSessions sessions) : IHubFilter
{
    public ValueTask<object?> InvokeMethodAsync(HubInvocationContext invocationContext,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        if (VisitorPrincipal.Is(invocationContext.Context.User))
        {
            return invocationContext.HubMethod.IsDefined(typeof(AllowVisitorAttribute))
                ? next(invocationContext) : throw new HubException("Sign in required.");
        }
        SessionState state = sessions.StateOf(invocationContext.Context.User);
        if (state == SessionState.Ended || (state == SessionState.ViewOnly
            && !invocationContext.HubMethod.IsDefined(typeof(AllowViewingAttribute))))
        {
            throw new HubException(AccountsModule.SessionExpiredCode);
        }
        return next(invocationContext);
    }
}
