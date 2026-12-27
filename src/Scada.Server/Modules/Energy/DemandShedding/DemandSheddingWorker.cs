using Scada.Server.Modules.Licensing;

namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>啟用後依設定的取樣間隔以實際需量判斷卸載與復歸；儲存設定本身不下命令。</summary>
internal sealed partial class DemandSheddingWorker(IServiceScopeFactory scopes, TimeProvider clock,
    IRunPermit permit, ILogger<DemandSheddingWorker> logger) : BackgroundService
{
    /// <summary>每秒檢查一次，提早不到半秒仍算到時間，避免計時誤差多等一秒。</summary>
    private static readonly TimeSpan Tolerance = TimeSpan.FromMilliseconds(500);

    private DemandTimers timers;
    private DateTimeOffset nextSample;
    private int revision;
    private bool reconciled;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            if (!permit.Allowed)
            {
                timers = default;
                continue;
            }

            try
            {
                await PollAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(logger, error);
            }
        }
    }

    internal async Task PollAsync(CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        DemandSettingsView settings = await scope.ServiceProvider.GetRequiredService<DemandSheddingSettingsService>()
            .ReadAsync(token);
        DemandSheddingExecution execution = scope.ServiceProvider.GetRequiredService<DemandSheddingExecution>();
        if (!reconciled)
        {
            await execution.ReconcileAlarmsAsync(settings, token);
            reconciled = true;
        }

        if (!settings.Enabled)
        {
            await execution.EndAsync(token);
        }

        // 改過設定後重新計時
        if (!settings.Enabled || settings.Limits() is not { } limits || settings.Revision != revision)
        {
            timers = default;
            nextSample = default;
            revision = settings.Revision;
            return;
        }

        DateTimeOffset now = clock.GetUtcNow();
        if (now < nextSample)
        {
            return;
        }

        nextSample = now + TimeSpan.FromSeconds(settings.SampleIntervalSec) - Tolerance;
        double? demand = await scope.ServiceProvider.GetRequiredService<DemandMeter>().ReadAsync(settings.SourceId, token);
        (timers, DemandAction action, int stage) = DemandSheddingRules.Step(limits,
            [.. settings.Stages.Select(item => item.EstimatedKw ?? 0)], settings.StageCount, await execution.ShedStagesAsync(token),
            timers, now, demand);
        if (action == DemandAction.Shed)
        {
            await execution.ShedAsync(settings, stage, demand!.Value, now, token);
        }
        else if (action == DemandAction.Restore)
        {
            await execution.RestoreAsync(stage, demand!.Value, now, token);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "需量卸載判斷失敗")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
