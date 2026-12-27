using Scada.Server.Modules.Screens.Resolvers;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Modules.Energy.Meters;

/// <summary>能源管理的電表頁 <c>energy:electric</c> 與水表頁 <c>energy:water</c>：該類型全部的表與其點位，虛擬電表的成員也在其中。</summary>
internal sealed class MeterScreenResolver(ScadaDbContext database, RoleAccess access) : IContentScreenResolver
{
    private const string Prefix = "energy:";

    public bool Handles(string screen) =>
        screen.StartsWith(Prefix, StringComparison.Ordinal) && MeterCatalog.IsKind(screen[Prefix.Length..]);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        access.CanOnSubsystemAsync(principal, MeterCatalog.Subsystem, RoleActions.View, token);

    public async Task<string[]?> VisitorScopeAsync(ClaimsPrincipal principal, CancellationToken token) =>
        VisitorPrincipal.Is(principal) ? await access.VisibleSubsystemsAsync(principal, token) ?? [] : null;

    public async Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token) =>
        (await ContentAsync(screen, only, token))?.PointIds();

    public async Task<PageContent?> ContentAsync(string screen, string[]? only, CancellationToken token)
    {
        string kind = screen[Prefix.Length..];
        HashSet<Guid> meters = [.. (await MeterDirectory.ReadAsync(database, token))
            .Where(meter => meter.Kind == kind).Select(meter => meter.EquipmentId)];
        var points = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => meters.Contains(point.EquipmentId))
            .Select(point => new { point.PointId, point.EquipmentId }).ToListAsync(token);
        return new PageContent(meters,
            points.GroupBy(point => point.EquipmentId, point => point.PointId).ToDictionary(group => group.Key, group => group.ToArray()),
            [], []);
    }
}
