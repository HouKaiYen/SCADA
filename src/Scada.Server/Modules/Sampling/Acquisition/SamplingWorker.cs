using Scada.Server.Modules.Points;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Sampling.Acquisition;

internal sealed partial class SamplingWorker(
    IServiceScopeFactory scopes, IPointReader reader, ModbusDriver modbus, BacnetDriver bacnet,
    TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress, CurrentReadings current, CommunicationHealth health,
    RawReadingCache rawReadings, IRunPermit permit, ILogger<SamplingWorker> logger) : BackgroundService
{
    /// <summary>檢查設定、讀取模擬點位與存入數值點位的週期；通訊讀取不受此限制。</summary>
    private static readonly TimeSpan Tick = TimeSpan.FromSeconds(1);

    /// <summary>兩次處理讀取結果的最短間隔；累積的結果一起處理，讀取很快時也不會不斷重複判斷。</summary>
    private static readonly TimeSpan CollectFor = TimeSpan.FromMilliseconds(100);

    private readonly ConnectionLoops<IReadOnlyList<AddressRead>> loops =
        new(clock, (error, connectionId) => LogReadFailed(logger, error, connectionId));
    private readonly ConnectionReader devices = new(modbus, bacnet, clock, logger);
    private readonly SamplingStore store = new(scopes, clock, updates, progress);

    private readonly ReadingEvaluator evaluator = new(reader, clock, progress, current, health, rawReadings);

    /// <summary>每個點位目前的讀值，以及等待存檔的紀錄。</summary>
    private SampleLedger Ledger => evaluator.Ledger;

    /// <summary>目前使用的設定，以及開始檢查設定的時間：早於此刻提交的變更都已包含。</summary>
    private SamplingPlan? plan;
    private DateTime planAsOf;
    private bool stopped;

    /// <summary>進行中的資料庫工作；一次只做一件，資料庫變慢時不影響讀取與判斷。</summary>
    private Task<SamplingStore.DatabaseWork>? working;
    private DateTimeOffset nextTick = DateTimeOffset.MinValue;
    private bool checkDue;
    private bool saveBlocked;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (true)
            {
                await RunPassAsync(stoppingToken);
                await Task.Delay(CollectFor, clock, stoppingToken);
                TimeSpan untilTick = nextTick - clock.GetUtcNow();
                if (working is not { IsCompleted: true } && untilTick > TimeSpan.Zero)
                {
                    await loops.WaitAsync(untilTick, clock, stoppingToken);
                }
            }
        }
        finally
        {
            await loops.DisposeAsync();
            await SaveRemainingAsync();
        }
    }

    /// <summary>執行一次處理，並等相關的資料庫工作全部完成。</summary>
    internal async Task RunRoundAsync(CancellationToken cancellationToken)
    {
        do
        {
            await RunPassAsync(cancellationToken);
            if (working is not null)
            {
                await ((Task)working).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            }
        }
        while (working is not null);
    }

    private async Task RunPassAsync(CancellationToken cancellationToken)
    {
        try
        {
            await ProcessAsync(cancellationToken);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            LogProcessingFailed(logger, error);
        }
    }

    /// <summary>處理已完成的讀取：先更新讀值並通知警報與連動，再存檔並推送到畫面。</summary>
    private async Task ProcessAsync(CancellationToken cancellationToken)
    {
        DateTimeOffset now = clock.GetUtcNow();
        bool tick = now >= nextTick;
        if (tick)
        {
            nextTick = now + Tick;
            checkDue = true;
            saveBlocked = false;
        }

        bool refresh = await FinishDatabaseWorkAsync(cancellationToken);
        IReadOnlyList<(Guid Connection, IReadOnlyList<AddressRead> Reads)> results = loops.Take();
        if (plan is { } settings)
        {
            // 試用結束時不讀取設備，只把點位標示為停用，避免最後的數值被當成即時值
            if (stopped == permit.Allowed)
            {
                stopped = !permit.Allowed;
                refresh = true;
                evaluator.ForgetReads();
                if (stopped)
                {
                    // 先通知停止再改寫讀值，警報與連動才不會把停用當成通訊中斷
                    progress.Stopped();
                }
            }

            if (refresh)
            {
                Follow(settings);
            }

            if (tick || refresh)
            {
                await evaluator.EvaluateSimulatedAsync(settings, stopped, cancellationToken);
            }

            if (refresh)
            {
                evaluator.EvaluateAll(settings, stopped);
            }

            foreach ((_, IReadOnlyList<AddressRead> reads) in results)
            {
                evaluator.Evaluate(settings, reads, stopped);
            }

            evaluator.Publish(settings, tick || refresh, stopped, planAsOf);
        }

        if (working is null && (checkDue || (Ledger.HasUnsaved && !saveBlocked)))
        {
            working = store.WorkAsync(Ledger.TakeUnsaved(), checkDue, plan is not null && !stopped, cancellationToken);
            checkDue = false;
        }
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>依目前設定調整要持續讀取的連線。</summary>
    private void Follow(SamplingPlan settings)
    {
        modbus.Keep(stopped ? new HashSet<Guid>() : settings.KeptConnections);
        bacnet.Keep(stopped ? [] : settings.KeptBacnetDevices);
        evaluator.Forget(settings, stopped);

        loops.Run(devices.JobsFor(settings, stopped));
    }

    /// <summary>套用已完成的資料庫工作；重讀了設定時回傳 true。</summary>
    private async Task<bool> FinishDatabaseWorkAsync(CancellationToken cancellationToken)
    {
        if (working is not { IsCompleted: true } finished)
        {
            return false;
        }

        working = null;
        try
        {
            SamplingStore.DatabaseWork work = await finished;
            planAsOf = work.AsOf ?? planAsOf;
            if (work.Loaded is not { } loaded)
            {
                return false;
            }

            plan = loaded.Plan;
            evaluator.Load(plan, loaded.Histories.Keys);
            Ledger.Load(new SampleRules(plan.PointIds, plan.Measurements, plan.States, plan.Heartbeats),
                loaded.Stored, loaded.Histories);
            current.Replace(Ledger.Latest.Values);
            return true;
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            // 下一秒由資料庫重讀設定，並補存還沒存入的讀值
            Ledger.RestoreUnsaved();
            store.Reset();
            saveBlocked = true;
            LogSaveFailed(logger, error);
            return false;
        }
    }

    /// <summary>停止服務前存入剩下的讀值。</summary>
    private async Task SaveRemainingAsync()
    {
        try
        {
            if (working is not null)
            {
                await ((Task)working).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
                if (!working.IsCompletedSuccessfully)
                {
                    Ledger.RestoreUnsaved();
                }
            }

            Ledger.RecordMeasurements(Now);
            if (Ledger.HasUnsaved)
            {
                await store.SaveAsync(Ledger.TakeUnsaved());
            }
        }
        catch (Exception error)
        {
            LogSaveFailed(logger, error);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Unable to process SCADA readings.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to read connection {ConnectionId}.")]
    private static partial void LogReadFailed(ILogger logger, Exception error, Guid connectionId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to save SCADA samples.")]
    private static partial void LogSaveFailed(ILogger logger, Exception error);

}
