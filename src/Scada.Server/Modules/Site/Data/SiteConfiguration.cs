namespace Scada.Server.Modules.Site;

internal sealed class SiteConfiguration
{
    public bool Singleton { get; init; } = true;
    public const int MaxNameLength = 50;

    /// <summary>案場名稱；尚未設定時為 null。</summary>
    public string? Name { get; set; }
    public int Revision { get; set; }
    public int PublicViewRevision { get; set; }
    public bool PublicViewExternal { get; set; }
}
