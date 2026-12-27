using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Site.PublicViewing;

namespace Scada.Server.Modules.Site;

internal sealed class SiteAccessScope(ScadaDbContext database) : ISiteViewingScope
{
    public bool IsSubsystem(string subsystemId) => SiteConfigurationService.SubsystemIds.Contains(subsystemId);

    public async Task<string[]> PublicSubsystemsAsync(RequestSource source, CancellationToken token)
    {
        bool allowed = source.External
            ? await database.Set<SiteConfiguration>().AsNoTracking().AnyAsync(item => item.PublicViewExternal, token)
            : new InternalNetworks(await database.Set<SiteInternalNetwork>().AsNoTracking().ToListAsync(token)).Contains(source.Address);
        if (!allowed)
        {
            return [];
        }
        return await database.Set<SiteSubsystem>().AsNoTracking().Where(item => item.Enabled && item.PublicView)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).Select(item => item.Id).ToArrayAsync(token);
    }

    public Task<bool> HasPageAsync(string subsystemId, Guid pageId, CancellationToken token) =>
        database.Set<SiteSubsystemPage>().AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == pageId, token);

    public async Task<List<(string SubsystemId, Guid PageId)>> PagesInAsync(string[] subsystems, CancellationToken token)
    {
        List<SiteSubsystemPage> links = await database.Set<SiteSubsystemPage>().AsNoTracking()
            .Where(link => subsystems.Contains(link.SubsystemId)).ToListAsync(token);
        return [.. links.Select(link => (link.SubsystemId, link.PageId))];
    }
}
