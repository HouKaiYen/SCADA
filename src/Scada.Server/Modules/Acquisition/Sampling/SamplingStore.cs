using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>取樣的資料庫工作：存入讀值並推送到畫面、檢查設定是否變更並重讀。一次只能執行一件，由呼叫端控制。</summary>
internal sealed class SamplingStore(
    IServiceScopeFactory scopes, TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress)
{
    private readonly DataWatch watch = new(clock);

    /// <summary>一次資料庫工作的結果；AsOf 為開始檢查設定的時間，Loaded 為重讀的設定；沒有檢查或沒有變更時為 null。</summary>
    public sealed record DatabaseWork(DateTime? AsOf, Loaded? Loaded);
    public sealed record Loaded(SamplingPlan Plan, IReadOnlyDictionary<Guid, PointHistory> Histories, List<PointSample> Stored);

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>存入讀值並推送到畫面；check 為 true 時接著檢查設定，有變更就重讀。</summary>
    public async Task<DatabaseWork> WorkAsync(SampleBatch batch, bool check, bool sampling, CancellationToken cancellationToken)
    {
        DateTime asOf = Now;
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        if (batch.Added.Count > 0)
        {
            try
            {
                await batch.SaveAsync(database, cancellationToken);
            }
            finally
            {
                // 存檔後才推送：部分頁面收到通知會重新查詢資料庫。存檔失敗時畫面仍要更新
                await updates.PointSamplesChangedAsync(batch.Newest());
            }
        }

        if (!check)
        {
            return new DatabaseWork(null, null);
        }

        if (sampling)
        {
            progress.Saved(asOf);
        }

        DataChanges changes = await watch.CheckAsync(database, cancellationToken);
        if (!changes.Settings)
        {
            return new DatabaseWork(asOf, null);
        }

        if (changes.All)
        {
            await DataRevision.TrimAsync(database, cancellationToken);
        }

        SamplingPlan loaded = await SamplingPlan.LoadAsync(database, cancellationToken);
        return new DatabaseWork(asOf, new Loaded(loaded,
            await PointHistory.LoadAsync(database, loaded.Heartbeats.Keys, cancellationToken),
            await LatestSamples.All(database).AsNoTracking().ToListAsync(cancellationToken)));
    }

    /// <summary>只存入讀值，不推送也不檢查設定。</summary>
    public async Task SaveAsync(SampleBatch batch)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        await batch.SaveAsync(scope.ServiceProvider.GetRequiredService<ScadaDbContext>(), CancellationToken.None);
    }

    /// <summary>下一次檢查時重讀設定。</summary>
    public void Reset() => watch.Reset();
}
