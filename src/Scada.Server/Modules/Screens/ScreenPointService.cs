using Scada.Server.Modules.Screens.Diagnostics;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Screens.Resolvers;
using System.Security.Claims;

namespace Scada.Server.Modules.Screens;

/// <summary>依畫面識別找出解析器，檢查帳號權限後回傳畫面的點位（點位集合經快取，權限每次檢查）。</summary>
internal sealed class ScreenPointService(IEnumerable<IScreenResolver> resolvers, ScreenPointCache cache) : IScreenPoints
{
    /// <summary>帳號可查看且畫面存在時回傳點位集合；否則回傳 null。</summary>
    public bool RequiresActiveSession(string screen) => DiagnosticScreen.IsDiagnostic(screen);

    public async Task<IReadOnlySet<Guid>?> ResolveAsync(ClaimsPrincipal principal, string screen, CancellationToken token)
    {
        IScreenResolver? resolver = resolvers.FirstOrDefault(item => item.Handles(screen));
        if (resolver is null || !await resolver.CanViewAsync(principal, screen, token))
        {
            return null;
        }
        string[]? only = await resolver.VisitorScopeAsync(principal, token);
        string key = only is null ? screen : $"{screen}|{string.Join(',', only.Order())}";
        return await cache.GetOrCreateAsync(key, () => resolver.PointsAsync(screen, only, token));
    }
}
