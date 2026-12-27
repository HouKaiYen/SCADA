using Scada.Server.Modules.Acquisition.History;
using Scada.Server.Modules.Alarms.Detection;

namespace Scada.Server.Modules.PointTrends;

/// <summary>每分鐘確認各點位仍在記錄；啟動後與每小時整理一次每小時統計。</summary>
internal sealed partial class PointTrendWorker(IServiceScopeFactory scopes, ISamplingProgress progress, TimeProvider clock,
    ILogger<PointTrendWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    /// <summary>整點後稍等，最後一輪讀值與記錄時段都已存入。</summary>
    private static readonly TimeSpan Settling = TimeSpan.FromMinutes(2);

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        Task.WhenAll(RepeatAsync(ExtendAsync, stoppingToken), RepeatAsync(SummarizeAsync, stoppingToken));

    private DateTime? extended;
    private DateTime? summarized;

    /// <summary>採集有新進度才算仍在記錄；試用到期、停機或採集停頓時不延長。</summary>
    private async Task ExtendAsync(IServiceProvider services, CancellationToken token)
    {
        if (progress.LastSaved is not DateTime at || at == extended)
        {
            return;
        }

        Guid[] points = [.. (await services.GetRequiredService<RecordedPoints>().ListAsync(null, token))
            .Where(point => point.Recording).Select(point => point.Id)];
        await services.GetRequiredService<PointRecordingStore>().ExtendAsync(points, at, token);
        extended = at;
    }

    private async Task SummarizeAsync(IServiceProvider services, CancellationToken token)
    {
        DateTime settled = clock.GetUtcNow().UtcDateTime - Settling;
        DateTime hour = settled.AddTicks(-(settled.Ticks % TimeSpan.TicksPerHour));
        if (hour == summarized)
        {
            return;
        }

        PointHourStore hours = services.GetRequiredService<PointHourStore>();
        foreach (RecordedPoint point in await services.GetRequiredService<RecordedPoints>().ListAsync(null, token))
        {
            await hours.SummarizeAsync(point.Id, hour, token);
        }
        summarized = hour;
    }

    private async Task RepeatAsync(Func<IServiceProvider, CancellationToken, Task> run, CancellationToken token)
    {
        using PeriodicTimer timer = new(Interval, clock);
        do
        {
            try
            {
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                await run(scope.ServiceProvider, token);
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                LogFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(token));
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法整理數值曲線的統計，稍後再試")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
