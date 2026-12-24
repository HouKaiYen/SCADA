using Microsoft.EntityFrameworkCore;
using System.Net.Sockets;
using NModbus;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition;

internal sealed partial class SamplingWorker(
    IServiceScopeFactory scopes, IPointReader reader, ModbusDriver modbus, BacnetDriver bacnet,
    TimeProvider clock, IRealtimeUpdates updates, SamplingProgress progress, CommunicationHealth health,
    RawReadingCache rawReadings, ILogger<SamplingWorker> logger) : BackgroundService
{
    private sealed record Target(Guid PointId, string Address, PointSample? Previous);
    private sealed record ModbusTarget(ModbusConnection Connection, ModbusDevice Device, ModbusPoint Point, PointSample? Previous)
    {
        public bool Disabled => !Connection.Enabled || !Device.Enabled;
    }

    private sealed record BacnetTarget(BacnetDevice Device, BacnetPoint Point, PointSample? Previous);
    private sealed record DerivedTarget(PointDecodingConfiguration Configuration, PointSample? Previous);

    /// <summary>連線或模組被停用時，其點位的取樣品質。</summary>
    internal const string DisabledQuality = "disabled";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        do
        {
            try
            {
                // 先記下開始時間：這一輪讀到的設定一定不早於此刻已提交的內容
                DateTime startedAt = clock.GetUtcNow().UtcDateTime;
                await SampleAsync(stoppingToken);
                progress.Completed(startedAt);
            }
            catch (Exception error) when (error is NpgsqlException or DbUpdateException)
            {
                LogSaveFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task SampleAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DbSet<PointSample> samples = database.Set<PointSample>();
        Dictionary<Guid, PointSample> readings = [];
        IReadOnlyDictionary<Guid, TimeSpan> heartbeats = await ReliabilityService.HeartbeatIntervalsAsync(database, cancellationToken);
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
        Dictionary<Guid, List<ModbusFailure?>> outcomes = [];
        foreach (ModbusTarget target in modbusTargets)
        {
            if (target.Disabled)
            {
                RecordRawReading(target.Point.PointId, null, target.Previous, DisabledQuality);
                continue;
            }

            double? value = null;
            ModbusFailure? failure = null;
            try
            {
                value = await modbus.ReadAsync(target.Connection, target.Device, target.Point, cancellationToken);
            }
            catch (Exception error) when (error is IOException or SocketException or TimeoutException
                or UnauthorizedAccessException or SlaveException)
            {
                failure = ModbusFailure.Classify(error);
                LogModbusReadFailed(logger, error, target.Point.PointId);
            }
            RecordRawReading(target.Point.PointId, value, target.Previous);
            rawReadings.Record(target.Point.PointId, new RawReading(target.Point.Area, target.Point.Address,
                clock.GetUtcNow().UtcDateTime, value is double raw ? (int)raw : null, failure));
            if (!outcomes.TryGetValue(target.Device.DeviceId, out List<ModbusFailure?>? own))
            {
                outcomes[target.Device.DeviceId] = own = [];
            }
            own.Add(failure);
        }

        DateTime finishedAt = clock.GetUtcNow().UtcDateTime;
        foreach ((Guid moduleId, List<ModbusFailure?> results) in outcomes)
        {
            health.Record(moduleId, results, finishedAt);
        }
        health.Forget([.. modbusTargets.Select(target => target.Device.DeviceId).Distinct()]);
        rawReadings.Forget(modbusTargets.Select(target => target.Point.PointId).ToHashSet());

        List<BacnetTarget> bacnetTargets = await (
            from binding in database.Set<BacnetPoint>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join equipment in database.Set<Device>() on point.DeviceId equals equipment.Id
            join device in database.Set<BacnetDevice>() on equipment.Id equals device.DeviceId
            where point.Enabled && !point.IsCalculated && equipment.Protocol == "bacnetIp"
            select new BacnetTarget(device, binding, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);
        foreach (BacnetTarget target in bacnetTargets)
        {
            double? value = null;
            try
            {
                value = bacnet.Read(target.Device, target.Point, cancellationToken);
            }
            catch (Exception error) when (error is IOException or SocketException or TimeoutException
                || error.GetType() == typeof(Exception))
            {
                LogBacnetReadFailed(logger, error, target.Point.PointId);
            }
            RecordRawReading(target.Point.PointId, value, target.Previous);
        }

        List<DerivedTarget> derived = await (
            from configuration in database.Set<PointDecodingConfiguration>()
            join point in database.Set<Point>() on configuration.PointId equals point.Id
            where point.Enabled && point.IsCalculated
            select new DerivedTarget(configuration, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);
        foreach (DerivedTarget target in derived)
        {
            PointDecodingRule rule = target.Configuration.ReadRule();
            DecodedReading result = PointDecoder.Evaluate(rule, readings);
            // 多位元組合不可判定時值與品質可能不變，但組合位元或來源品質變了仍要記一筆，畫面才會更新
            bool sourceChanged = rule.Mode == PointDecodingMode.BitCombo && result.Value is null
                && rule.Sources.Any(id => readings.TryGetValue(id, out PointSample? source)
                    && source.SampledAt > target.Previous?.SampledAt);
            AddSample(samples, target.Configuration.PointId, result.Value, result.Quality, target.Previous, heartbeats,
                sourceChanged, PointDecoder.UndefinedCombination(rule, readings));
        }

        PointSample[] changed = database.ChangeTracker.Entries<PointSample>().Select(entry => entry.Entity).ToArray();
        if (await database.SaveChangesAsync(cancellationToken) > 0)
        {
            await updates.PointSamplesChangedAsync(changed);
        }

        void RecordRawReading(Guid pointId, double? value, PointSample? previous, string? quality = null)
        {
            quality ??= value.HasValue ? "good" : "communicationLost";
            readings[pointId] = AddSample(samples, pointId, value, quality, previous, heartbeats);
        }
    }

    private PointSample AddSample(DbSet<PointSample> samples, Guid pointId, double? value, string quality, PointSample? previous,
        IReadOnlyDictionary<Guid, TimeSpan> heartbeats, bool changed = false, string? bits = null)
    {
        DateTime sampledAt = clock.GetUtcNow().UtcDateTime;
        sampledAt = sampledAt.AddTicks(-(sampledAt.Ticks % TimeSpan.TicksPerMicrosecond));
        if (!changed && previous is not null && previous.Value == value && previous.Quality == quality
            && (!value.HasValue || !heartbeats.TryGetValue(pointId, out TimeSpan interval)
                || sampledAt - previous.SampledAt < interval))
        {
            return previous;
        }

        if (previous is not null)
        {
            DateTime nextTimestamp = previous.SampledAt.AddTicks(TimeSpan.TicksPerMicrosecond);
            if (sampledAt < nextTimestamp)
            {
                sampledAt = nextTimestamp;
            }
        }
        PointSample reading = new(pointId, sampledAt, value, quality) { Bits = bits };
        samples.Add(reading);
        return reading;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to save SCADA samples.")]
    private static partial void LogSaveFailed(ILogger logger, Exception error);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read Modbus point {PointId}.")]
    private static partial void LogModbusReadFailed(ILogger logger, Exception error, Guid pointId);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Unable to read BACnet point {PointId}.")]
    private static partial void LogBacnetReadFailed(ILogger logger, Exception error, Guid pointId);
}
