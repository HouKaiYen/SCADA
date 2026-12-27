using System.Security.Claims;

namespace Scada.Server.Modules.Screens.Resolvers;

/// <summary>監控總覽 <c>overview</c>：不推點位，改推依帳號過濾的狀態彙總，所以任何登入帳號都能訂閱。</summary>
internal sealed class OverviewScreenResolver : IScreenResolver
{
    public bool Handles(string screen) => screen == OverviewService.Screen;

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) => Task.FromResult(true);

    public Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token) => Task.FromResult<Guid[]?>([]);
}
