using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Screens;

/// <summary>子系統頁面 <c>page:{子系統代碼}:{頁面識別碼}</c>：該子系統放在該頁的設備點位。</summary>
internal sealed class PageScreenResolver(ScadaDbContext database, RoleAccess access) : IScreenResolver
{
    public bool Handles(string screen) => screen.StartsWith("page:", StringComparison.Ordinal);

    public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
        ScreenSnapshotService.TryParsePage(screen, out string subsystemId, out Guid pageId)
            ? access.CanViewPageAsync(principal, RoleAccess.Slug(subsystemId, pageId), token)
            : Task.FromResult(false);

    public async Task<Guid[]?> PointsAsync(string screen, CancellationToken token)
    {
        if (!ScreenSnapshotService.TryParsePage(screen, out string subsystemId, out Guid pageId)
            || !await database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token))
        {
            return null;
        }
        IQueryable<Guid> equipment = database.Set<EquipmentItem>()
            .Where(item => item.SubsystemId == subsystemId && item.PageId == pageId).Select(item => item.Id);
        return await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => equipment.Contains(point.EquipmentId)).Select(point => point.PointId).ToArrayAsync(token);
    }
}
