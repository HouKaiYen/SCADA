using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Cameras;

/// <summary>攝影機跟著頁面本身，頁面刪除時才會移除。</summary>
internal sealed class CameraSiteLayouts(ScadaDbContext database) : ISiteLayoutSource
{
    public async Task<IReadOnlyList<SiteLayout>> RemovedByAsync(SiteLayoutChange change, CancellationToken token)
    {
        Guid[] filmed = await database.Set<Camera>().Select(camera => camera.PageId).Distinct().ToArrayAsync(token);
        return [.. filmed.Where(page => !change.Pages.Contains(page))
            .Select(page => new SiteLayout(CameraService.Subsystem, page))];
    }
}
