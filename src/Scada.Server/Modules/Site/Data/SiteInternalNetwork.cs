namespace Scada.Server.Modules.Site;

/// <summary>免登入查看的一個內部網段或排除位址。</summary>
internal sealed record SiteInternalNetwork(string Network, bool Excluded, string Description = "");
