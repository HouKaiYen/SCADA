namespace Scada.Server.Modules.Site;

/// <summary>案場配置變更前需要知道哪些設備放在子系統與頁面上，由擁有設備的模組提供。</summary>
internal interface ISiteEquipmentSource
{
    Task<IReadOnlyList<SiteEquipment>> ListAsync(CancellationToken token);
}

/// <summary>一台設備的所在位置；不使用頁面的子系統沒有頁面。</summary>
internal sealed record SiteEquipment(Guid Id, string Name, string SubsystemId, Guid? PageId);
