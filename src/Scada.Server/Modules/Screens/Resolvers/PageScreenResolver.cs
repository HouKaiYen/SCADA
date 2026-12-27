using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens.Resolvers;

/// <summary>子系統頁面 <c>page:{子系統代碼}:{頁面識別碼}</c>：該頁上出現的設備點位，含另外放置與點位總表的格子。</summary>
internal sealed partial class PageScreenResolver(ScadaDbContext database, PageContentReader contents, RoleAccess access) : IContentScreenResolver
{
    public bool Handles(string screen) => TryParse(screen, out _, out _);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        TryParse(screen, out string subsystemId, out Guid pageId)
            ? access.CanViewPageAsync(principal, RoleAccess.Slug(subsystemId, pageId), token)
            : Task.FromResult(false);

    public async Task<string[]?> VisitorScopeAsync(ClaimsPrincipal principal, CancellationToken token) =>
        VisitorPrincipal.Is(principal) ? await access.VisibleSubsystemsAsync(principal, token) ?? [] : null;

    public async Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token) =>
        (await ContentAsync(screen, only, token))?.PointIds();

    public async Task<PageContent?> ContentAsync(string screen, string[]? only, CancellationToken token)
    {
        if (!TryParse(screen, out string subsystemId, out Guid pageId)
            || !await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token))
        {
            return null;
        }
        return await contents.ReadAsync(subsystemId, pageId, only, token);
    }

    private static bool TryParse(string screen, out string subsystemId, out Guid pageId)
    {
        Match match = PageScreen().Match(screen);
        subsystemId = match.Groups[1].Value;
        return Guid.TryParse(match.Groups[2].Value, out pageId);
    }

    [GeneratedRegex("^page:([a-z0-9][a-z0-9-]{0,31}):([0-9a-fA-F-]{36})$", RegexOptions.CultureInvariant)]
    private static partial Regex PageScreen();
}
