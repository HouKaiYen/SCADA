namespace Scada.Server.Modules.Energy;

/// <summary>計價方案費率版本的修訂號；方案固定由程式定義，新增、修改、刪除版本都比對此修訂號。</summary>
internal sealed class TariffRatePlan
{
    public required string PlanId { get; set; }
    public int Revision { get; set; }
}

/// <summary>一個方案自某日起採用的費率。</summary>
internal sealed class TariffRateVersion
{
    public Guid Id { get; set; }
    public required string PlanId { get; set; }
    public DateOnly EffectiveFrom { get; set; }
    public List<TariffRate> Rates { get; set; } = [];
}

/// <summary>版本中的一項單價或每月金額（元）。</summary>
internal sealed class TariffRate
{
    public Guid VersionId { get; set; }
    public required string Item { get; set; }
    public decimal Amount { get; set; }
}
