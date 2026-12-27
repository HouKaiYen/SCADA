using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Sampling;

internal sealed partial class SamplingWorker(
    IServiceScopeFactory scopes, IPointReader reader, ModbusDriver modbus, BacnetDriver bacnet,
    TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress, CurrentReadings current, CommunicationHealth health,
    RawReadingCache rawReadings, IRunPermit permit, ILogger<SamplingWorker> logger) : BackgroundService
{
    /// <summary>連線或模組被停用時，其點位的取樣品質。</summary>
    internal const string DisabledQuality = "disabled";

    /// <summary>檢查設定、讀取模擬點位與存入數值點位的週期；通訊讀取不受此限制。</summary>
    private static readonly TimeSpan Tick = TimeSpan.FromSeconds(1);

    /// <summary>兩次處理讀取結果的最短間隔；累積的結果一起處理，讀取很快時也不會不斷重複判斷。</summary>
    private static readonly TimeSpan CollectFor = TimeSpan.FromMilliseconds(100);

    private readonly ConnectionLoops<IReadOnlyList<AddressRead>> loops =
        new(clock, (error, connectionId) => LogReadFailed(logger, error, connectionId));
    private readonly SampleLedger ledger = new();
    private readonly ConnectionReader devices = new(modbus, bacnet, clock, logger);
    private readonly SamplingStore store = new(scopes, clock, updates, progress);

    /// <summary>每個位址以目前設定最近一次的讀取。</summary>
    private readonly Dictionary<Guid, AddressRead> latest = [];

    /// <summary>還沒以目前設定讀過的位址，以及使用它們的點位；published 是交給警報與連動的複本。</summary>
    private HashSet<Guid> waiting = [];
    private HashSet<Guid> published = [];
    private bool waitingChanged;

    /// <summary>
    /// 沒有變化也要處理的位址：自己或由其換算的點位要依週期或心跳記錄。其他位址讀到相同的值時略過，
    /// 設備讀取很快，絕大多數讀值沒有變化。
    /// </summary>
    private HashSet<Guid> timed = [];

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
                latest.Clear();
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
                await EvaluateSimulatedAsync(settings, cancellationToken);
            }

            if (refresh)
            {
                EvaluateAll(settings);
            }

            foreach ((_, IReadOnlyList<AddressRead> reads) in results)
            {
                Evaluate(settings, reads);
            }

            Publish(settings, tick || refresh);
        }

        if (working is null && (checkDue || (ledger.HasUnsaved && !saveBlocked)))
        {
            working = store.WorkAsync(ledger.TakeUnsaved(), checkDue, plan is not null && !stopped, cancellationToken);
            checkDue = false;
        }
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>依目前設定調整要持續讀取的連線。</summary>
    private void Follow(SamplingPlan settings)
    {
        modbus.Keep(stopped ? new HashSet<Guid>() : settings.KeptConnections);
        bacnet.Keep(stopped ? [] : settings.KeptBacnetDevices);
        rawReadings.Forget(settings.Addresses.Keys.ToHashSet());
        // 停止採集時通訊狀態未知，不沿用停止前的結果
        health.Forget(stopped ? [] : settings.ModuleIds);
        // 停用、刪除或改過設定的位址不沿用舊讀值
        foreach (Guid stale in latest.Where(item => !IsCurrent(settings, item.Value)).Select(item => item.Key).ToArray())
        {
            latest.Remove(stale);
        }

        loops.Run(devices.JobsFor(settings, stopped));
    }

    /// <summary>更新模擬點位與由其換算的點位；停止採集時標示為停用。</summary>
    private async Task EvaluateSimulatedAsync(SamplingPlan settings, CancellationToken cancellationToken)
    {
        foreach (SamplingPlan.SimulatedTarget target in settings.Simulated)
        {
            double? value = stopped ? null : await reader.ReadAsync(target.Address, cancellationToken);
            ledger.Set(target.PointId, value, stopped ? DisabledQuality : QualityOf(value), Now);
        }

        EvaluateDerived(settings, settings.Simulated.Select(target => target.PointId));
    }

    /// <summary>設定改變或停止採集後，重新決定全部點位的讀值。</summary>
    private void EvaluateAll(SamplingPlan settings)
    {
        waiting = [.. settings.Unlisted];
        foreach (SamplingPlan.AddressTarget target in settings.Addresses.Values)
        {
            if (stopped || !target.Enabled)
            {
                SetIfChanged(target.PointId, null, DisabledQuality);
            }
            else if (latest.TryGetValue(target.PointId, out AddressRead? read))
            {
                SetIfChanged(target.PointId, read.Value, QualityOf(read.Value));
            }
            else
            {
                waiting.Add(target.PointId);
            }
        }

        waitingChanged = true;
        foreach (SamplingPlan.DerivedTarget target in settings.Derived)
        {
            EvaluateDerived(target);
        }

        // 這些不是新的讀取，不因記錄週期到了而再留存一筆
        void SetIfChanged(Guid pointId, double? value, string quality)
        {
            if (ledger.Latest.GetValueOrDefault(pointId) is not { } before || before.Value != value || before.Quality != quality)
            {
                ledger.Set(pointId, value, quality, Now);
            }
        }
    }

    /// <summary>套用一條連線剛讀完的一輪，以及由其換算的點位。</summary>
    private void Evaluate(SamplingPlan settings, IReadOnlyList<AddressRead> reads)
    {
        List<Guid> updated = new(reads.Count);
        Dictionary<Guid, List<CommunicationFailure?>> outcomes = [];
        foreach (AddressRead read in reads)
        {
            // 讀取期間停用、刪除、停止採集或改過設定的位址不採用
            if (stopped || !IsCurrent(settings, read))
            {
                continue;
            }

            SamplingPlan.AddressTarget target = read.Target;
            Guid pointId = target.PointId;
            bool unchanged = latest.TryGetValue(pointId, out AddressRead? before) && before.Value == read.Value;
            latest[pointId] = read;
            rawReadings.Record(pointId, new RawReading(target.Area, target.Address, read.ReadAt, read.Value, read.Failure));
            if (!unchanged || timed.Contains(pointId))
            {
                updated.Add(pointId);
                waitingChanged |= waiting.Remove(pointId);
                ledger.Set(pointId, read.Value, QualityOf(read.Value), Now);
            }

            if (!outcomes.TryGetValue(target.DeviceId, out List<CommunicationFailure?>? own))
            {
                outcomes[target.DeviceId] = own = [];
            }

            own.Add(read.Failure);
        }

        foreach ((Guid moduleId, List<CommunicationFailure?> results) in outcomes)
        {
            health.Record(moduleId, results, Now);
        }

        EvaluateDerived(settings, updated);
    }

    private void EvaluateDerived(SamplingPlan settings, IEnumerable<Guid> updated)
    {
        foreach (SamplingPlan.DerivedTarget target in updated.SelectMany(source => settings.DerivedFrom[source]).Distinct())
        {
            EvaluateDerived(target);
        }
    }

    private void EvaluateDerived(SamplingPlan.DerivedTarget target)
    {
        // 來源位址還沒以目前設定讀過：不以過去的讀值計算
        if (target.Sources.Any(waiting.Contains))
        {
            waitingChanged |= waiting.Add(target.PointId);
            return;
        }

        waitingChanged |= waiting.Remove(target.PointId);
        IReadOnlyDictionary<Guid, PointSample> readings = ledger.Latest;
        DecodedReading result = PointDecoder.Evaluate(target.Rule, readings);
        // 多位元組合不可判定時值與品質可能不變，但組合位元或來源品質變了仍要記一筆，畫面才會更新
        bool sourceChanged = target.Rule.Mode == PointDecodingMode.BitCombo && result.Value is null
            && target.Rule.Sources.Any(id => readings.TryGetValue(id, out PointSample? source)
                && source.SampledAt > readings.GetValueOrDefault(target.PointId)?.SampledAt);
        ledger.Set(target.PointId, result.Value, result.Quality, Now, sourceChanged,
            PointDecoder.UndefinedCombination(target.Rule, readings));
    }

    /// <summary>讓警報與連動使用最新讀值，不等待存檔。</summary>
    private void Publish(SamplingPlan settings, bool due)
    {
        if (due)
        {
            ledger.RecordMeasurements(Now);
        }

        IReadOnlyList<PointSample> changed = ledger.TakeChanged();
        current.Apply(changed);
        if (waitingChanged)
        {
            published = waiting.ToHashSet();
        }

        if (!stopped && (due || waitingChanged || changed.Count > 0))
        {
            progress.Completed(new SamplingRound(planAsOf, published));
        }

        waitingChanged = false;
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
            timed = [.. plan.Heartbeats.Keys, .. loaded.Histories.Keys];
            timed.UnionWith(plan.Derived.Where(target => timed.Contains(target.PointId)).SelectMany(target => target.Sources).ToArray());
            ledger.Load(new SampleRules(plan.PointIds, plan.Measurements, plan.States, plan.Heartbeats),
                loaded.Stored, loaded.Histories);
            current.Replace(ledger.Latest.Values);
            return true;
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            // 下一秒由資料庫重讀設定，並補存還沒存入的讀值
            ledger.RestoreUnsaved();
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
                    ledger.RestoreUnsaved();
                }
            }

            ledger.RecordMeasurements(Now);
            if (ledger.HasUnsaved)
            {
                await store.SaveAsync(ledger.TakeUnsaved());
            }
        }
        catch (Exception error)
        {
            LogSaveFailed(logger, error);
        }
    }

    private static string QualityOf(double? value) => value.HasValue ? "good" : "communicationLost";

    private static bool IsCurrent(SamplingPlan settings, AddressRead read) =>
        settings.Addresses.TryGetValue(read.Target.PointId, out SamplingPlan.AddressTarget? own) && own.Enabled
        && (ReferenceEquals(own, read.Target) || own.Settings.Equals(read.Target.Settings));

    [LoggerMessage(Level = LogLevel.Error, Message = "Unable to process SCADA readings.")]
    private static partial void LogProcessingFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to read connection {ConnectionId}.")]
    private static partial void LogReadFailed(ILogger logger, Exception error, Guid connectionId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to save SCADA samples.")]
    private static partial void LogSaveFailed(ILogger logger, Exception error);

}
