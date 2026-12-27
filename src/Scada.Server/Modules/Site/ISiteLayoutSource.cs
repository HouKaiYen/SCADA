namespace Scada.Server.Modules.Site;

/// <summary>頁面上的版面內容由其他模組提供，案場配置變更前列出會一併刪除的版面。</summary>
internal interface ISiteLayoutSource
{
    Task<IReadOnlyList<SiteLayout>> RemovedByAsync(SiteLayoutChange change, CancellationToken token);
}

/// <summary>一個子系統頁面上的版面。</summary>
internal sealed record SiteLayout(string SubsystemId, Guid PageId);

/// <summary>變更後保留的頁面，以及各子系統仍使用的頁面。</summary>
internal sealed record SiteLayoutChange(IReadOnlySet<Guid> Pages, IReadOnlySet<(string SubsystemId, Guid PageId)> Links);
