namespace Scada.Server.Modules.Energy;

/// <summary>啟用後每秒依實際需量判斷卸載與復歸；儲存設定本身不下命令。</summary>
internal sealed partial class DemandSheddingWorker(IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<DemandSheddingWorker> logger) : BackgroundService
{
    private DemandTimers timers;
    private int revision;
    private bool reconciled;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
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

    private async Task PollAsync(CancellationToken token)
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

        // 停用時維持現狀；改過設定後重新計時
        if (!settings.Enabled || settings.Limits() is not { } limits || settings.Revision != revision)
        {
            timers = default;
            revision = settings.Revision;
            return;
        }

        double? demand = await scope.ServiceProvider.GetRequiredService<DemandMeter>().ReadAsync(settings.SourceId, token);
        (timers, DemandAction action, int stage) = DemandSheddingSimulation.Step(limits,
            [.. settings.ActiveStages().Select(item => item.EstimatedKw ?? 0)], await execution.ShedStagesAsync(token),
            timers, clock.GetUtcNow(), demand);
        if (action == DemandAction.Shed)
        {
            await execution.ShedAsync(settings, stage, demand!.Value, token);
        }
        else if (action == DemandAction.Restore)
        {
            await execution.RestoreAsync(stage, demand!.Value, token);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "需量卸載判斷失敗")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
