using System.Security.Claims;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Graphics;

namespace Scada.Server.Modules.Screens;

/// <summary>
/// 舊版圖控頁 <c>graphics:{slug}</c>：圖面上標記的點位。供舊入口 <c>SubscribePage(slug)</c> 走同一推送管線，
/// 舊 slug 圖控移除時（add-subsystem-graphics 任務 5.3）一併移除。
/// </summary>
internal sealed class GraphicPageScreenResolver(GraphicsService graphics, RoleAccess access) : IScreenResolver
{
    private const string Prefix = "graphics:";

    internal static string Screen(string slug) => Prefix + slug;

    public bool Handles(string screen) => screen.StartsWith(Prefix, StringComparison.Ordinal);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        access.CanViewPageAsync(principal, screen[Prefix.Length..], token);

    public Task<Guid[]?> PointsAsync(string screen, CancellationToken token) =>
        graphics.PagePointsAsync(screen[Prefix.Length..], token);
}
