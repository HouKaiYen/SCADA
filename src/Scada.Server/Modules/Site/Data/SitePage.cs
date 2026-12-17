namespace Scada.Server.Modules.Site;

internal sealed record SitePage(Guid Id, string Name, int SortOrder, Guid? PlanId = null);
