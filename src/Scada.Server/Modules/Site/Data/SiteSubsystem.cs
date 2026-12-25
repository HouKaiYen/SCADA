namespace Scada.Server.Modules.Site;

internal sealed record SiteSubsystem(string Id, bool Enabled, int SortOrder = 0, bool PublicView = false);
