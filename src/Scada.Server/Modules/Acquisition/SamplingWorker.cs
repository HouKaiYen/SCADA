using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using System.Net.Sockets;
using Scada.Server.Database;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

internal sealed partial class SamplingWorker(
    IServiceScopeFactory scopes, IPointReader reader, ModbusDriver modbus, BacnetDriver bacnet,
    TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress, CurrentReadings current, CommunicationHealth health,
    RawReadingCache rawReadings, IRunPermit permit, ILogger<SamplingWorker> logger) : BackgroundService
{
    /// <summary>一個位址的一次讀取；Settings 是讀取當時的通訊設定，與目前不同時不採用。</summary>
    private sealed record AddressRead(Guid PointId, object Settings, double? Value, ModbusFailure? Failure, DateTime ReadAt);

    /// <summary>連線或模組被停用時，其點位的取樣品質。</summary>
    internal const string DisabledQuality = "disabled";

    /// <summary>每輪最多等待各連線讀完的時間；沒讀完的連線留到之後的輪次。</summary>
    private static readonly TimeSpan RoundPatience = TimeSpan.FromSeconds(1);

    private readonly ConnectionPolls<IReadOnlyList<AddressRead>> polls = new(RoundPatience, clock);

    /// <summary>每個位址最近一次的讀取，供所屬連線還沒讀完的輪次沿用。</summary>
    private readonly Dictionary<Guid, AddressRead> latest = [];

    /// <summary>目前使用的設定；讀取或存檔失敗後，下一輪由資料庫重讀。</summary>
    private SamplingPlan? plan;
    private readonly DataWatch watch = new(clock);

    /// <summary>需要留存歷史的點位，以及各自上一筆留存的歷史。</summary>
    private Dictionary<Guid, PointHistory> recorded = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            await RunRoundAsync(stoppingToken);
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>執行一輪；失敗時下一輪由資料庫重讀設定與讀值。</summary>
    internal async Task RunRoundAsync(CancellationToken cancellationToken)
    {
        try
        {
            // 試用結束時不讀取設備，只把點位標示為停用，避免最後的數值被當成即時值；不算完成一輪採集
            await SampleAsync(!permit.Allowed, cancellationToken);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            watch.Reset();
            LogSaveFailed(logger, error);
        }
    }

    /// <summary>執行一輪取樣；存檔後先通知警報與連動，再推送到畫面。</summary>
    private async Task SampleAsync(bool stopped, CancellationToken cancellationToken)
    {
        if (stopped)
        {
            // 先通知停止再改寫讀值，警報與連動才不會把停用當成通訊中斷
            progress.Stopped();
        }

        // 先記下開始時間：這一輪讀到的設定一定不早於此刻已提交的內容
        DateTime startedAt = clock.GetUtcNow().UtcDateTime;
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        SamplingPlan settings = await PlanAsync(database, cancellationToken);
        IReadOnlyDictionary<Guid, PointSample> previous = current.Of(settings.PointIds);
        Dictionary<Guid, PointSample> readings = new(settings.PointIds.Count);
        HashSet<Guid> waiting = [.. settings.Unlisted];
        List<PointSample> added = [];
        List<PointSample> superseded = [];
        List<PointSample> promoted = [];

        foreach (SamplingPlan.SimulatedTarget target in settings.Simulated)
        {
            if (stopped)
            {
                RecordRawReading(target.PointId, null, DisabledQuality);
                continue;
            }

            RecordRawReading(target.PointId, await reader.ReadAsync(target.Address, cancellationToken));
        }

        HashSet<Guid> fresh = await ReadAsync(settings, stopped, cancellationToken);
        Dictionary<Guid, List<ModbusFailure?>> outcomes = [];
        foreach (SamplingPlan.ModbusTarget target in settings.Modbus)
        {
            Record(target.Point.PointId, target.Device.DeviceId, target.Enabled, target.Point.Area, target.Point.Address);
        }
        foreach (SamplingPlan.BacnetTarget target in settings.Bacnet)
        {
            Record(target.Point.PointId, target.Device.DeviceId, target.Enabled, target.Point.Area(), target.Point.ObjectInstance);
        }

        DateTime finishedAt = clock.GetUtcNow().UtcDateTime;
        foreach ((Guid moduleId, List<ModbusFailure?> results) in outcomes)
        {
            health.Record(moduleId, results, finishedAt);
        }
        // 停止採集時通訊狀態未知，不沿用停止前的結果
        health.Forget(stopped ? [] : settings.ModuleIds);

        foreach (SamplingPlan.DerivedTarget target in settings.Derived)
        {
            // 來源位址還沒以目前設定讀過：不以過去的讀值計算
            if (target.Sources.Any(waiting.Contains))
            {
                waiting.Add(target.PointId);
                continue;
            }

            DecodedReading result = PointDecoder.Evaluate(target.Rule, readings);
            // 多位元組合不可判定時值與品質可能不變，但組合位元或來源品質變了仍要記一筆，畫面才會更新
            bool sourceChanged = target.Rule.Mode == PointDecodingMode.BitCombo && result.Value is null
                && target.Rule.Sources.Any(id => readings.TryGetValue(id, out PointSample? source)
                    && source.SampledAt > previous.GetValueOrDefault(target.PointId)?.SampledAt);
            AddSample(target.PointId, result.Value, result.Quality, sourceChanged,
                PointDecoder.UndefinedCombination(target.Rule, readings));
        }

        if (added.Count > 0)
        {
            await SaveSamplesAsync(database, added, superseded, promoted, cancellationToken);
            Keep(promoted.Select(sample => sample with { CurrentOnly = false }));
            Keep(added.Where(sample => !sample.CurrentOnly));
            current.Apply(added);
        }
        if (!stopped)
        {
            progress.Completed(new Alarms.SamplingRound(startedAt, waiting));
        }
        if (added.Count > 0)
        {
            await updates.PointSamplesChangedAsync(added);
        }

        void Record(Guid pointId, Guid deviceId, bool enabled, string area, int address)
        {
            if (stopped || !enabled)
            {
                RecordRawReading(pointId, null, DisabledQuality);
                return;
            }

            RecordLatest(pointId);
            if (!fresh.Contains(pointId))
            {
                return;
            }

            AddressRead read = latest[pointId];
            rawReadings.Record(pointId, new RawReading(area, address, read.ReadAt, read.Value, read.Failure));
            if (!outcomes.TryGetValue(deviceId, out List<ModbusFailure?>? own))
            {
                outcomes[deviceId] = own = [];
            }
            own.Add(read.Failure);
        }

        void RecordRawReading(Guid pointId, double? value, string? quality = null) =>
            readings[pointId] = AddSample(pointId, value, quality ?? (value.HasValue ? "good" : "communicationLost"));

        // 連線還沒讀完時沿用最近一次的讀值；數值相同不會重複存入，前一輪存檔失敗時則補存
        void RecordLatest(Guid pointId)
        {
            if (latest.TryGetValue(pointId, out AddressRead? read))
            {
                // 沿用的舊讀值不因週期到了而再留存一筆
                string quality = read.Value.HasValue ? "good" : "communicationLost";
                PointSample? before = previous.GetValueOrDefault(pointId);
                readings[pointId] = !fresh.Contains(pointId) && before?.Value == read.Value && before?.Quality == quality
                    ? before!
                    : AddSample(pointId, read.Value, quality);
            }
            else
            {
                waiting.Add(pointId);
            }
        }

        // 值或品質改變（或心跳到期）時寫一筆作為目前值，另決定這筆是否留存為歷史：
        // 水電表與選擇要記錄的數值點依儲存週期與門檻；其他數值點只在第一筆與品質改變時；狀態點位與可靠度綁定的點位每筆都留存
        PointSample AddSample(Guid pointId, double? value, string quality, bool changed = false, string? bits = null)
        {
            DateTime sampledAt = clock.GetUtcNow().UtcDateTime;
            sampledAt = sampledAt.AddTicks(-(sampledAt.Ticks % TimeSpan.TicksPerMicrosecond));
            PointSample? before = previous.GetValueOrDefault(pointId);
            PointHistory? history = settings.States.Contains(pointId) ? null : recorded.GetValueOrDefault(pointId);
            bool beats = settings.Heartbeats.TryGetValue(pointId, out TimeSpan interval);
            bool keep = history is not null
                ? history.Rule.Keeps(history.Kept, value, quality, sampledAt)
                : !settings.Measurements.Contains(pointId) || beats || before?.Quality != quality;
            bool unchanged = !changed && before is not null && before.Value == value && before.Quality == quality
                && (!value.HasValue || !beats || sampledAt - before.SampledAt < interval);
            if (unchanged && (history is null || !keep))
            {
                return before!;
            }

            if (before is not null)
            {
                DateTime nextTimestamp = before.SampledAt.AddTicks(TimeSpan.TicksPerMicrosecond);
                if (sampledAt < nextTimestamp)
                {
                    sampledAt = nextTimestamp;
                }

                if (before.CurrentOnly)
                {
                    // 品質改變前的最後一筆正常讀值改為歷史，累計讀值的最後一段用量才不會少算
                    (before.Quality == "good" && quality != before.Quality ? promoted : superseded).Add(before);
                }
            }
            PointSample reading = new(pointId, sampledAt, value, quality) { Bits = bits, CurrentOnly = !keep };
            added.Add(reading);
            return reading;
        }
    }

    /// <summary>取得目前的設定；設定有變更、滿檢查週期或前一輪失敗時由資料庫重讀設定與讀值。</summary>
    private async Task<SamplingPlan> PlanAsync(ScadaDbContext database, CancellationToken cancellationToken)
    {
        DataChanges changes = await watch.CheckAsync(database, cancellationToken);
        if (!changes.Settings && plan is not null)
        {
            return plan;
        }
        if (changes.All)
        {
            await DataRevision.TrimAsync(database, cancellationToken);
        }

        SamplingPlan loaded = await SamplingPlan.LoadAsync(database, cancellationToken);
        recorded = new(await PointHistory.LoadAsync(database, loaded.Heartbeats.Keys, cancellationToken));
        current.Replace(await LatestSamples.All(database).AsNoTracking().ToListAsync(cancellationToken));
        // 停用、刪除或改過設定的位址不沿用舊讀值
        foreach (Guid stale in latest.Where(item => !IsCurrent(loaded, item.Value)).Select(item => item.Key).ToArray())
        {
            latest.Remove(stale);
        }
        rawReadings.Forget(loaded.AddressIds);
        return plan = loaded;
    }

    /// <summary>讀取通訊啟用中的位址，回傳這一輪有新讀取的位址。不同連線同時讀取；同一條連線的位址依序分段讀取。</summary>
    private async Task<HashSet<Guid>> ReadAsync(SamplingPlan settings, bool stopped, CancellationToken cancellationToken)
    {
        modbus.Keep(stopped ? new HashSet<Guid>() : settings.KeptConnections);
        bacnet.Keep(stopped ? [] : settings.KeptBacnetDevices);
        Dictionary<Guid, Func<Task<IReadOnlyList<AddressRead>>>> reads = [];
        if (!stopped)
        {
            foreach (IGrouping<Guid, SamplingPlan.ModbusTarget> connection in settings.Modbus.Where(target => target.Enabled)
                .GroupBy(target => target.Connection.Id))
            {
                reads[connection.Key] = () => ReadModbusAsync([.. connection], cancellationToken);
            }
            // 每台 BACnet/IP 設備各自讀取，沒有回應的設備不拖慢其他設備
            foreach (IGrouping<Guid, SamplingPlan.BacnetTarget> device in settings.Bacnet.Where(target => target.Enabled)
                .GroupBy(target => target.Device.DeviceId))
            {
                reads[device.Key] = () => ReadBacnetAsync([.. device], cancellationToken);
            }
        }
        else
        {
            latest.Clear();
        }

        HashSet<Guid> fresh = [];
        foreach (AddressRead read in (await polls.CollectAsync(reads, cancellationToken)).Values.SelectMany(items => items))
        {
            // 讀取期間停用、刪除或改過設定的位址不採用
            if (!stopped && IsCurrent(settings, read))
            {
                latest[read.PointId] = read;
                fresh.Add(read.PointId);
            }
        }
        return fresh;
    }

    private static bool IsCurrent(SamplingPlan settings, AddressRead read) =>
        settings.Settings.TryGetValue(read.PointId, out object? own) && own.Equals(read.Settings);

    private void Keep(IEnumerable<PointSample> samples)
    {
        foreach (PointSample sample in samples)
        {
            if (recorded.TryGetValue(sample.PointId, out PointHistory? history))
            {
                recorded[sample.PointId] = history with { Kept = sample };
            }
        }
    }

    /// <summary>整批存入本輪讀值，同時刪除被取代的僅供目前值紀錄，或把其中要保留的改為歷史。</summary>
    private static async Task SaveSamplesAsync(ScadaDbContext database, List<PointSample> added,
        List<PointSample> superseded, List<PointSample> promoted, CancellationToken cancellationToken)
    {
        Guid[] addedPoints = [.. added.Select(sample => sample.PointId)];
        DateTime[] addedTimes = [.. added.Select(sample => sample.SampledAt)];
        double?[] values = [.. added.Select(sample => sample.Value)];
        string[] qualities = [.. added.Select(sample => sample.Quality)];
        bool[] currentOnly = [.. added.Select(sample => sample.CurrentOnly)];
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // 一次敘述寫入全部讀值；上萬個點位同時改變時，逐筆新增會讓一輪採集超過一秒
        await database.Database.ExecuteSqlAsync($"""
            INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only)
            SELECT * FROM unnest({addedPoints}, {addedTimes}, {values}, {qualities}, {currentOnly})
            """, cancellationToken);
        if (superseded.Count == 0 && promoted.Count == 0)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        Guid[] points = [.. superseded.Select(sample => sample.PointId)];
        DateTime[] times = [.. superseded.Select(sample => sample.SampledAt)];
        await database.Database.ExecuteSqlAsync($"""
            DELETE FROM scada_point_samples AS sample USING unnest({points}, {times}) AS old(point_id, sampled_at)
            WHERE sample.point_id = old.point_id AND sample.sampled_at = old.sampled_at AND sample.current_only
            """, cancellationToken);
        Guid[] keptPoints = [.. promoted.Select(sample => sample.PointId)];
        DateTime[] keptTimes = [.. promoted.Select(sample => sample.SampledAt)];
        await database.Database.ExecuteSqlAsync($"""
            UPDATE scada_point_samples AS sample SET current_only = FALSE
            FROM unnest({keptPoints}, {keptTimes}) AS old(point_id, sampled_at)
            WHERE sample.point_id = old.point_id AND sample.sampled_at = old.sampled_at
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    /// <summary>讀取一條連線的位址，相鄰位址合併讀取。</summary>
    private async Task<IReadOnlyList<AddressRead>> ReadModbusAsync(SamplingPlan.ModbusTarget[] targets, CancellationToken cancellationToken)
    {
        Dictionary<Guid, object> settings = targets.ToDictionary(target => target.Point.PointId, target => target.Settings);
        IReadOnlyList<ModbusBatchReader.Result> results = await ModbusBatchReader.ReadAsync(modbus, targets[0].Connection,
            [.. targets.Select(target => new ModbusBatchReader.Request(target.Point.PointId, target.Device, target.Point))],
            clock, (error, pointId) => LogModbusReadFailed(logger, error, pointId), cancellationToken);
        return [.. results.Select(result => new AddressRead(result.PointId, settings[result.PointId], result.Value,
            result.Failure, result.ReadAt))];
    }

    /// <summary>讀取一台 BACnet/IP 設備的物件，多個物件合併讀取。</summary>
    private async Task<IReadOnlyList<AddressRead>> ReadBacnetAsync(SamplingPlan.BacnetTarget[] targets,
        CancellationToken cancellationToken)
    {
        IReadOnlyList<BacnetRead> reads = await bacnet.TryReadAsync(targets[0].Device,
            [.. targets.Select(target => target.Point)], cancellationToken);
        DateTime readAt = clock.GetUtcNow().UtcDateTime;
        List<AddressRead> results = new(targets.Length);
        foreach ((SamplingPlan.BacnetTarget target, BacnetRead read) in targets.Zip(reads))
        {
            if (read.Error is { } error)
            {
                LogBacnetReadFailed(logger, error, target.Point.PointId);
            }

            results.Add(new AddressRead(target.Point.PointId, target.Settings, read.Value, read.Failure, readAt));
        }

        return results;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to save SCADA samples.")]
    private static partial void LogSaveFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read Modbus point {PointId}.")]
    private static partial void LogModbusReadFailed(ILogger logger, Exception error, Guid pointId);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read BACnet point {PointId}.")]
    private static partial void LogBacnetReadFailed(ILogger logger, Exception error, Guid pointId);
}
