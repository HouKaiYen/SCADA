using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Licensing;

/// <summary>點位額度：每個啟用的通訊位址計 1 點，計算點與虛擬點不計。</summary>
internal sealed class PointQuota(ScadaDbContext database, LicenseWorker license)
{
    private const long LockKey = 0x5343_4144_4151_5441;

    public Task<int> UsedAsync(CancellationToken token) =>
        database.Set<Point>().CountAsync(point => point.Enabled && !point.IsCalculated, token);

    /// <summary>在交易開始時呼叫：排隊等候其他啟用操作完成，並回傳目前已用的點數。</summary>
    public async Task<int> BeginAsync(CancellationToken token)
    {
        await database.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", token);
        return await UsedAsync(token);
    }

    /// <summary>在提交前呼叫：超過授權時回傳原因，呼叫端須放棄整批變更。</summary>
    public async Task<string?> CheckAsync(int before, CancellationToken token) =>
        Problem(license.Current, before, await UsedAsync(token));

    /// <summary>沒有授權或原本就超過上限時為試用模式，不限制點數。</summary>
    internal static string? Problem(LicenseState state, int before, int after) => state.Grant switch
    {
        null => null,
        { PointLimit: int limit } when before > limit || after <= before => null,
        { PointLimit: int limit } when after > limit => $"點位額度不足：需要 {after} 點，授權 {limit} 點，目前已用 {before} 點。",
        { ExpiresOn: { } last } when state.Expired => $"授權已於 {last:yyyy/MM/dd} 到期，不能再啟用新的點位。",
        _ => null
    };
}
