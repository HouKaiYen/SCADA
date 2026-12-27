using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens.Resolvers;

/// <summary>整個子系統 <c>subsystem:{子系統代碼}</c>：不分頁面的全部設備與其點位，供不分頁面顯示的電梯頁使用。</summary>
internal sealed partial class SubsystemScreenResolver(ScadaDbContext database, RoleAccess access) : IContentScreenResolver
{
    public bool Handles(string screen) => SubsystemScreen().IsMatch(screen);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        access.CanOnSubsystemAsync(principal, SubsystemOf(screen), RoleActions.View, token);

    public async Task<string[]?> VisitorScopeAsync(ClaimsPrincipal principal, CancellationToken token) =>
        VisitorPrincipal.Is(principal) ? await access.VisibleSubsystemsAsync(principal, token) ?? [] : null;

    public async Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token) =>
        (await ContentAsync(screen, only, token))?.PointIds();

    public async Task<PageContent?> ContentAsync(string screen, string[]? only, CancellationToken token)
    {
        string subsystem = SubsystemOf(screen);
        if (!await database.Set<SiteSubsystem>().AnyAsync(item => item.Id == subsystem, token))
        {
            return null;
        }
        HashSet<Guid> equipment = [.. await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => item.SubsystemId == subsystem && (only == null || only.Contains(item.SubsystemId)))
            .Select(item => item.Id).ToListAsync(token)];
        var points = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => equipment.Contains(point.EquipmentId))
            .Select(point => new { point.PointId, point.EquipmentId }).ToListAsync(token);
        return new PageContent(equipment,
            points.GroupBy(point => point.EquipmentId, point => point.PointId).ToDictionary(group => group.Key, group => group.ToArray()),
            [], []);
    }

    private static string SubsystemOf(string screen) => SubsystemScreen().Match(screen).Groups[1].Value;

    [GeneratedRegex("^subsystem:([a-z0-9][a-z0-9-]{0,31})$", RegexOptions.CultureInvariant)]
    private static partial Regex SubsystemScreen();
}
