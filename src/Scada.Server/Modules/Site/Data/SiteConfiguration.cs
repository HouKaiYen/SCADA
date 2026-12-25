namespace Scada.Server.Modules.Site;

internal sealed class SiteConfiguration
{
    public bool Singleton { get; init; } = true;
    public int Revision { get; set; }
    public int PublicViewRevision { get; set; }
    public bool PublicViewExternal { get; set; }
}
