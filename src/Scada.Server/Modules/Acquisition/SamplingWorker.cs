using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using System.Net.Sockets;
using Scada.Server.Database;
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
    TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress, CommunicationHealth health,
    RawReadingCache rawReadings, IRunPermit permit, ILogger<SamplingWorker> logger) : BackgroundService
{
    private sealed record Target(Guid PointId, string Address, PointSample? Previous);
    private sealed record ModbusTarget(ModbusConnection Connection, ModbusDevice Device, ModbusPoint Point, PointSample? Previous)
    {
        /// <summary>試用已結束，全部停止採集。</summary>
        public bool Stopped { get; init; }

        public bool Disabled => Stopped || !Connection.Enabled || !Device.Enabled;
        public object Settings => (Connection, Device, Point);
    }

    private sealed record BacnetTarget(BacnetDevice Device, BacnetPoint Point, PointSample? Previous)
    {
        /// <summary>試用已結束，全部停止採集。</summary>
        public bool Stopped { get; init; }

        public bool Disabled => Stopped || !Device.Enabled;
        public object Settings => (Device, Point);
    }

    /// <summary>一個位址的一次讀取；Settings 是讀取當時的通訊設定，與目前不同時不採用。</summary>
    private sealed record AddressRead(Guid PointId, object Settings, double? Value, ModbusFailure? Failure, DateTime ReadAt);

    private sealed record DerivedTarget(PointDecodingConfiguration Configuration, PointSample? Previous);

    /// <summary>連線或模組被停用時，其點位的取樣品質。</summary>
    internal const string DisabledQuality = "disabled";

    /// <summary>每輪最多等待各連線讀完的時間；沒讀完的連線留到之後的輪次。</summary>
    private static readonly TimeSpan RoundPatience = TimeSpan.FromSeconds(1);

    private static readonly IReadOnlyDictionary<Guid, TimeSpan> NoHeartbeats = new Dictionary<Guid, TimeSpan>();

    private readonly ConnectionPolls<IReadOnlyList<AddressRead>> polls = new(RoundPatience, clock);

    /// <summary>每個位址最近一次的讀取，供所屬連線還沒讀完的輪次沿用。</summary>
    private readonly Dictionary<Guid, AddressRead> latest = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            try
            {
                if (!permit.Allowed)
                {
                    // 不讀取設備，只把點位標示為停用，避免最後的數值被當成即時值；不算完成一輪採集
                    await SampleAsync(true, stoppingToken);
                    continue;
                }

                // 先記下開始時間：這一輪讀到的設定一定不早於此刻已提交的內容
                DateTime startedAt = clock.GetUtcNow().UtcDateTime;
                IReadOnlySet<Guid> waiting = await SampleAsync(false, stoppingToken);
                progress.Completed(new Alarms.SamplingRound(startedAt, waiting));
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogSaveFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>執行一輪取樣，回傳還沒有目前設定讀值的點位。</summary>
    private async Task<IReadOnlySet<Guid>> SampleAsync(bool stopped, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DbSet<PointSample> samples = database.Set<PointSample>();
        Dictionary<Guid, PointSample> readings = [];
        HashSet<Guid> waiting = [];
        List<PointSample> superseded = [];
        List<PointSample> promoted = [];
        // 數值型的量測（暫存器、BACnet 類比物件與數值解碼點位）只在品質改變時留存；類型直接取自本輪載入的設定
        HashSet<Guid> measurements = [];
        // 狀態點位（位元、代碼對照、位元組合）每次變化都留存，在水電表上也不套用週期與門檻
        HashSet<Guid> states = [];
        IReadOnlyDictionary<Guid, TimeSpan> heartbeats = await ReliabilityService.HeartbeatIntervalsAsync(database, cancellationToken);
        // 可靠度綁定的點位每一筆（含心跳）都要留存：累計時數與缺口判斷依這些紀錄
        IReadOnlyDictionary<Guid, PointHistory> recorded = await PointHistory.LoadAsync(database, heartbeats.Keys, cancellationToken);
        List<Target> targets = await (
            from binding in database.Set<PointBinding>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join device in database.Set<Device>() on point.DeviceId equals device.Id
            where point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new Target(point.Id, binding.Address, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);

        foreach (Target target in targets)
        {
            if (stopped)
            {
                RecordRawReading(target.PointId, null, target.Previous, DisabledQuality);
                continue;
            }

            double? value = await reader.ReadAsync(target.Address, cancellationToken);
            RecordRawReading(target.PointId, value, target.Previous);
        }

        List<ModbusTarget> modbusTargets = await (
            from binding in database.Set<ModbusPoint>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join equipment in database.Set<Device>() on point.DeviceId equals equipment.Id
            join device in database.Set<ModbusDevice>() on equipment.Id equals device.DeviceId
            join connection in database.Set<ModbusConnection>() on device.ConnectionId equals connection.Id
            where point.Enabled && !point.IsCalculated && equipment.Protocol == "modbus"
            orderby device.ConnectionId, device.UnitId, point.Id
            select new ModbusTarget(connection, device, binding, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);
        List<BacnetTarget> bacnetTargets = await (
            from binding in database.Set<BacnetPoint>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join equipment in database.Set<Device>() on point.DeviceId equals equipment.Id
            join device in database.Set<BacnetDevice>() on equipment.Id equals device.DeviceId
            where point.Enabled && !point.IsCalculated && equipment.Protocol == "bacnetIp"
            select new BacnetTarget(device, binding, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);

        if (stopped)
        {
            modbusTargets = [.. modbusTargets.Select(target => target with { Stopped = true })];
            bacnetTargets = [.. bacnetTargets.Select(target => target with { Stopped = true })];
        }

        // 不同連線同時讀取；同一條連線的位址依序分段讀取
        Dictionary<Guid, Func<Task<IReadOnlyList<AddressRead>>>> reads = modbusTargets.Where(target => !target.Disabled)
            .GroupBy(target => target.Connection.Id)
            .ToDictionary(group => group.Key, group =>
            {
                ModbusTarget[] targets = [.. group];
                return (Func<Task<IReadOnlyList<AddressRead>>>)(() => ReadModbusAsync(targets, cancellationToken));
            });
        // 每台 BACnet/IP 設備各自讀取，沒有回應的設備不拖慢其他設備
        foreach (IGrouping<Guid, BacnetTarget> device in bacnetTargets.Where(item => !item.Disabled)
            .GroupBy(item => item.Device.DeviceId))
        {
            BacnetTarget[] own = [.. device];
            reads[device.Key] = () => Task.Run<IReadOnlyList<AddressRead>>(
                () => ReadBacnet(own, cancellationToken), cancellationToken);
        }
        Dictionary<Guid, object> settings = modbusTargets.Where(target => !target.Disabled)
            .Select(target => (target.Point.PointId, target.Settings))
            .Concat(bacnetTargets.Where(target => !target.Disabled).Select(target => (target.Point.PointId, target.Settings)))
            .ToDictionary(item => item.PointId, item => item.Settings);
        // 讀取期間停用、刪除或改過設定的位址不採用
        HashSet<Guid> fresh = [];
        foreach (AddressRead read in (await polls.CollectAsync(reads, cancellationToken)).Values.SelectMany(items => items))
        {
            if (settings.TryGetValue(read.PointId, out object? current) && current.Equals(read.Settings))
            {
                latest[read.PointId] = read;
                fresh.Add(read.PointId);
            }
        }
        foreach (Guid stale in latest.Where(item => !settings.TryGetValue(item.Key, out object? current)
            || !current.Equals(item.Value.Settings)).Select(item => item.Key).ToArray())
        {
            latest.Remove(stale);
        }

        Dictionary<Guid, List<ModbusFailure?>> outcomes = [];
        measurements.UnionWith(modbusTargets.Where(target => target.Point.IsRegister()).Select(target => target.Point.PointId));
        measurements.UnionWith(bacnetTargets.Where(target => target.Point.IsAnalog()).Select(target => target.Point.PointId));
        foreach (ModbusTarget target in modbusTargets)
        {
            Guid pointId = target.Point.PointId;
            if (target.Disabled)
            {
                RecordRawReading(pointId, null, target.Previous, DisabledQuality);
                continue;
            }

            RecordLatest(pointId, target.Previous);
            if (!fresh.Contains(pointId)) continue;
            AddressRead read = latest[pointId];
            rawReadings.Record(pointId, new RawReading(target.Point.Area, target.Point.Address, read.ReadAt,
                read.Value, read.Failure));
            Outcome(target.Device.DeviceId, read.Failure);
        }
        foreach (BacnetTarget target in bacnetTargets)
        {
            Guid pointId = target.Point.PointId;
            if (target.Disabled)
            {
                RecordRawReading(pointId, null, target.Previous, DisabledQuality);
                continue;
            }

            RecordLatest(pointId, target.Previous);
            if (!fresh.Contains(pointId)) continue;
            AddressRead read = latest[pointId];
            rawReadings.Record(pointId, new RawReading(
                target.Point.Area(), target.Point.ObjectInstance, read.ReadAt, read.Value, read.Failure));
            Outcome(target.Device.DeviceId, read.Failure);
        }

        DateTime finishedAt = clock.GetUtcNow().UtcDateTime;
        foreach ((Guid moduleId, List<ModbusFailure?> results) in outcomes)
        {
            health.Record(moduleId, results, finishedAt);
        }
        // 停止採集時通訊狀態未知，不沿用停止前的結果
        health.Forget(stopped ? [] : [.. modbusTargets.Select(target => target.Device.DeviceId)
            .Concat(bacnetTargets.Select(target => target.Device.DeviceId)).Distinct()]);
        rawReadings.Forget(modbusTargets.Select(target => target.Point.PointId)
            .Concat(bacnetTargets.Select(target => target.Point.PointId)).ToHashSet());

        List<DerivedTarget> derived = await (
            from configuration in database.Set<PointDecodingConfiguration>()
            join point in database.Set<Point>() on configuration.PointId equals point.Id
            where point.Enabled && point.IsCalculated
            select new DerivedTarget(configuration, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);
        // 等待連線期間才新增或啟用的來源，本輪還沒讀；留到下一輪，不當成通訊中斷
        Guid[] unread = [.. derived.SelectMany(target => target.Configuration.ReadRule().SourceIds())
            .Where(id => !readings.ContainsKey(id)).Distinct()];
        if (unread.Length > 0)
        {
            waiting.UnionWith(await database.Set<Point>()
                .Where(point => unread.Contains(point.Id) && point.Enabled && !point.IsCalculated)
                .Select(point => point.Id).ToListAsync(cancellationToken));
        }

        foreach (DerivedTarget target in derived)
        {
            PointDecodingRule rule = target.Configuration.ReadRule();
            // 來源位址還沒以目前設定讀過：不以過去的讀值計算
            if (rule.SourceIds().Any(waiting.Contains))
            {
                waiting.Add(target.Configuration.PointId);
                continue;
            }

            (rule.IsNumeric() ? measurements : states).Add(target.Configuration.PointId);

            DecodedReading result = PointDecoder.Evaluate(rule, readings);
            // 多位元組合不可判定時值與品質可能不變，但組合位元或來源品質變了仍要記一筆，畫面才會更新
            bool sourceChanged = rule.Mode == PointDecodingMode.BitCombo && result.Value is null
                && rule.Sources.Any(id => readings.TryGetValue(id, out PointSample? source)
                    && source.SampledAt > target.Previous?.SampledAt);
            AddSample(target.Configuration.PointId, result.Value, result.Quality, target.Previous, heartbeats,
                sourceChanged, PointDecoder.UndefinedCombination(rule, readings));
        }

        PointSample[] changed = database.ChangeTracker.Entries<PointSample>().Select(entry => entry.Entity).ToArray();
        if (await SaveSamplesAsync(database, superseded, promoted, cancellationToken) > 0)
        {
            await updates.PointSamplesChangedAsync(changed);
        }
        return waiting;

        void Outcome(Guid deviceId, ModbusFailure? failure)
        {
            if (!outcomes.TryGetValue(deviceId, out List<ModbusFailure?>? own))
            {
                outcomes[deviceId] = own = [];
            }
            own.Add(failure);
        }

        void RecordRawReading(Guid pointId, double? value, PointSample? previous, string? quality = null)
        {
            quality ??= value.HasValue ? "good" : "communicationLost";
            readings[pointId] = AddSample(pointId, value, quality, previous, heartbeats);
        }

        // 連線還沒讀完時沿用最近一次的讀值；數值相同不會重複存入，前一輪存檔失敗時則補存
        void RecordLatest(Guid pointId, PointSample? previous)
        {
            if (latest.TryGetValue(pointId, out AddressRead? read))
            {
                // 沿用的舊讀值不因週期到了而再留存一筆
                string quality = read.Value.HasValue ? "good" : "communicationLost";
                readings[pointId] = !fresh.Contains(pointId) && previous?.Value == read.Value && previous?.Quality == quality
                    ? previous!
                    : AddSample(pointId, read.Value, quality, previous, heartbeats);
            }
            else
            {
                waiting.Add(pointId);
            }
        }

        // 值或品質改變（或心跳到期）時寫一筆作為目前值，另決定這筆是否留存為歷史：
        // 水電表與選擇要記錄的數值點依儲存週期與門檻；其他數值點只在第一筆與品質改變時；狀態點位與可靠度綁定的點位每筆都留存
        PointSample AddSample(Guid pointId, double? value, string quality, PointSample? previous,
            IReadOnlyDictionary<Guid, TimeSpan> intervals, bool changed = false, string? bits = null)
        {
            DateTime sampledAt = clock.GetUtcNow().UtcDateTime;
            sampledAt = sampledAt.AddTicks(-(sampledAt.Ticks % TimeSpan.TicksPerMicrosecond));
            PointHistory? history = states.Contains(pointId) ? null : recorded.GetValueOrDefault(pointId);
            bool keep = history is not null
                ? history.Rule.Keeps(history.Kept, value, quality, sampledAt)
                : !measurements.Contains(pointId) || heartbeats.ContainsKey(pointId) || previous?.Quality != quality;
            bool unchanged = !changed && previous is not null && previous.Value == value && previous.Quality == quality
                && (!value.HasValue || !intervals.TryGetValue(pointId, out TimeSpan interval)
                    || sampledAt - previous.SampledAt < interval);
            if (unchanged && (history is null || !keep))
            {
                return previous!;
            }

            if (previous is not null)
            {
                DateTime nextTimestamp = previous.SampledAt.AddTicks(TimeSpan.TicksPerMicrosecond);
                if (sampledAt < nextTimestamp)
                {
                    sampledAt = nextTimestamp;
                }

                if (previous.CurrentOnly)
                {
                    // 品質改變前的最後一筆正常讀值改為歷史，累計讀值的最後一段用量才不會少算
                    (previous.Quality == "good" && quality != previous.Quality ? promoted : superseded).Add(previous);
                }
            }
            PointSample reading = new(pointId, sampledAt, value, quality) { Bits = bits, CurrentOnly = !keep };
            samples.Add(reading);
            return reading;
        }
    }

    /// <summary>存入本輪讀值，同時刪除被取代的僅供目前值紀錄，或把其中要保留的改為歷史。</summary>
    private static async Task<int> SaveSamplesAsync(ScadaDbContext database, List<PointSample> superseded,
        List<PointSample> promoted, CancellationToken cancellationToken)
    {
        if (superseded.Count == 0 && promoted.Count == 0)
        {
            return await database.SaveChangesAsync(cancellationToken);
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        int saved = await database.SaveChangesAsync(cancellationToken);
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
        return saved;
    }

    /// <summary>讀取一條連線的位址，相鄰位址合併讀取。</summary>
    private async Task<IReadOnlyList<AddressRead>> ReadModbusAsync(ModbusTarget[] targets, CancellationToken cancellationToken)
    {
        Dictionary<Guid, object> settings = targets.ToDictionary(target => target.Point.PointId, target => target.Settings);
        IReadOnlyList<ModbusBatchReader.Result> results = await ModbusBatchReader.ReadAsync(modbus, targets[0].Connection,
            [.. targets.Select(target => new ModbusBatchReader.Request(target.Point.PointId, target.Device, target.Point))],
            clock, (error, pointId) => LogModbusReadFailed(logger, error, pointId), cancellationToken);
        return [.. results.Select(result => new AddressRead(result.PointId, settings[result.PointId], result.Value,
            result.Failure, result.ReadAt))];
    }

    private List<AddressRead> ReadBacnet(IReadOnlyList<BacnetTarget> targets, CancellationToken cancellationToken)
    {
        List<AddressRead> results = new(targets.Count);
        foreach (BacnetTarget target in targets)
        {
            BacnetRead read = bacnet.TryRead(target.Device, target.Point, cancellationToken);
            if (read.Error is { } error)
            {
                LogBacnetReadFailed(logger, error, target.Point.PointId);
            }
            results.Add(new AddressRead(
                target.Point.PointId, target.Settings, read.Value, read.Failure, clock.GetUtcNow().UtcDateTime));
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
