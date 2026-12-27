namespace Scada.Server.Modules.Licensing;

/// <summary>授權額度需要的已用點數，由點位模組提供。</summary>
internal interface IPointUsage
{
    /// <summary>啟用中、需計費的點位數。</summary>
    Task<int> CountBillableAsync(CancellationToken token);
}
