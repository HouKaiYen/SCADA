using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>提供稽核紀錄的設備名稱：子系統／頁面／設備。</summary>
internal sealed class EquipmentAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.Equipment];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        var rows = await (
            from item in database.Set<EquipmentItem>().AsNoTracking()
            where wanted.Contains(item.Id)
            join page in database.Set<SitePage>().AsNoTracking() on item.PageId equals page.Id into pages
            from page in pages.DefaultIfEmpty()
            select new { item.Id, item.Name, item.SubsystemId, PageName = page == null ? null : page.Name }).ToListAsync(token);
        return rows.ToDictionary(row => row.Id, row => string.Join(" / ",
            new[] { SiteConfigurationService.SubsystemNameOf(row.SubsystemId), row.PageName, row.Name }.Where(part => part is not null)));
    }
}
