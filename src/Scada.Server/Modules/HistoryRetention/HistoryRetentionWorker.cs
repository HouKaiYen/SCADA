using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.HistoryRetention;

/// <summary>啟動後、期限變更後與每天各刪除一次過期的歷史讀值。</summary>
internal sealed partial class HistoryRetentionWorker(IServiceScopeFactory scopes, IRunPermit permit, TimeProvider clock,
    ILogger<HistoryRetentionWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromDays(1);

    /// <summary>失敗（例如資料庫中斷）後較快再試。</summary>
    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(10);

    private readonly SemaphoreSlim requested = new(0, 1);

    /// <summary>期限已變更，立即執行，不等到隔天。</summary>
    public void RunSoon()
    {
        try
        {
            requested.Release();
        }
        catch (SemaphoreFullException)
        {
            // 已經排定執行
        }
    }

    public override void Dispose()
    {
        requested.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (true)
        {
            TimeSpan wait = Interval;
            try
            {
                // 試用結束後沒有新讀值，保留現況
                if (permit.Allowed)
                {
                    await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                    int removed = await scope.ServiceProvider.GetRequiredService<ExpiredSampleRemover>().RemoveAsync(stoppingToken);
                    if (removed > 0)
                    {
                        LogRemoved(logger, removed);
                    }
                }
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(logger, error);
                wait = Retry;
            }

            using CancellationTokenSource waiting = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            await Task.WhenAny(requested.WaitAsync(waiting.Token), Task.Delay(wait, clock, waiting.Token));
            await waiting.CancelAsync();
            stoppingToken.ThrowIfCancellationRequested();
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "已刪除 {Count} 筆超過保存期限的歷史讀值")]
    private static partial void LogRemoved(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法刪除過期的歷史讀值，稍後再試")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
