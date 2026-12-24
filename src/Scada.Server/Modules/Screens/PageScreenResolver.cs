using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>子系統頁面 <c>page:{子系統代碼}:{頁面識別碼}</c>：該頁上出現的設備點位，含另外放置與點位總表的格子。</summary>
internal sealed class PageScreenResolver(ScadaDbContext database, PageContentReader contents, RoleAccess access) : IScreenResolver
{
    public bool Handles(string screen) => screen.StartsWith("page:", StringComparison.Ordinal);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        ScreenSnapshotService.TryParsePage(screen, out string subsystemId, out Guid pageId)
            ? access.CanViewPageAsync(principal, RoleAccess.Slug(subsystemId, pageId), token)
            : Task.FromResult(false);

    public async Task<string[]?> VisitorScopeAsync(ClaimsPrincipal principal, CancellationToken token) =>
        VisitorPrincipal.Is(principal) ? await access.VisibleSubsystemsAsync(principal, token) ?? [] : null;

    public async Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token)
    {
        if (!ScreenSnapshotService.TryParsePage(screen, out string subsystemId, out Guid pageId)
            || !await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token))
        {
            return null;
        }
        PageContent content = await contents.ReadAsync(subsystemId, pageId, only, token);
        return [.. content.Points.Values.SelectMany(points => points)];
    }
}
