using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.ConfigVersions.Versions;

/// <summary>設定版本使用的平面圖要留到版本刪除，才能整份退回。</summary>
internal sealed class VersionPlanUsage(ScadaDbContext database) : ISitePlanUsage
{
    public IQueryable<Guid> UsedPlanIds() => database.Set<ConfigVersionPlan>().Select(used => used.PlanId);
}
