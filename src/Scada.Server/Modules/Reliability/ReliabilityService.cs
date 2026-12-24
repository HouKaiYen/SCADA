using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Reliability;

/// <summary>以通訊裝置為單位的可靠度（沒有所屬設備的點位），以及設定與累計的共用規則。</summary>
internal sealed class ReliabilityService(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record BindingInput(Guid OperatingPointId, double? OperatingValue,
        Guid FaultPointId, double? FaultValue, int? ValidForSeconds = null);

    /// <summary>畫面不設定有效期限時使用；採集每半個期限補記一筆，通訊中斷則立即記錄。</summary>
    private const int DefaultValidForSeconds = 600;

    /// <summary>運轉與過載可用同一點位的不同值，不可是同一訊號。</summary>
    public static bool TryRead(BindingInput input, out double operatingValue, out double faultValue, out int validFor)
    {
        operatingValue = input.OperatingValue ?? double.NaN;
        faultValue = input.FaultValue ?? double.NaN;
        validFor = input.ValidForSeconds ?? DefaultValidForSeconds;
        return validFor is >= 1 and <= 86400 && double.IsFinite(operatingValue) && double.IsFinite(faultValue)
            && (input.OperatingPointId != input.FaultPointId || operatingValue != faultValue);
    }

    /// <summary>PostgreSQL 時間只到微秒。</summary>
    public static DateTime Now(TimeProvider clock)
    {
        DateTime current = clock.GetUtcNow().UtcDateTime;
        return current.AddTicks(-(current.Ticks % TimeSpan.TicksPerMicrosecond));
    }

    public static async Task<IReadOnlyDictionary<Guid, TimeSpan>> HeartbeatIntervalsAsync(ScadaDbContext database,
        CancellationToken cancellationToken)
    {
        List<ReliabilityBindingMaintenance.Owned> all = await ReliabilityBindingMaintenance.OwnedBindings(database)
            .ToListAsync(cancellationToken);
        return all
            .GroupBy(owned => owned.EquipmentId ?? owned.Binding.DeviceId, owned => owned.Binding)
            .Select(group => group.MaxBy(binding => binding.EffectiveAt)!)
            .SelectMany(binding => new[]
            {
                (PointId: binding.OperatingPointId, binding.ValidForSeconds),
                (PointId: binding.FaultPointId, binding.ValidForSeconds),
            })
            .GroupBy(signal => signal.PointId)
            .ToDictionary(group => group.Key, group => TimeSpan.FromSeconds(group.Min(signal => signal.ValidForSeconds) / 2.0));
    }

    public async Task<OperationResult> ListDevicesAsync(CancellationToken cancellationToken) =>
        OperationResult.Completed(await database.Set<Device>().AsNoTracking()
            .OrderBy(device => device.Name).ThenBy(device => device.Id)
            .Select(device => new { device.Id, device.Name, device.CategoryCode }).ToListAsync(cancellationToken));

    private static object ToResponse(ReliabilityBinding binding) => new
    {
        binding.DeviceId,
        binding.EffectiveAt,
        binding.OperatingPointId,
        binding.OperatingValue,
        binding.FaultPointId,
        binding.FaultValue,
        binding.ValidForSeconds
    };

    private static IQueryable<ReliabilityBinding> Bindings(ScadaDbContext database, Guid deviceId) =>
        database.Set<ReliabilityBinding>().AsNoTracking().Where(binding => binding.DeviceId == deviceId
            && !database.Set<EquipmentPoint>().Any(point => point.PointId == binding.OperatingPointId));

    public async Task<OperationResult> GetBindingAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        ReliabilityBinding? binding = await Bindings(database, deviceId).OrderByDescending(item => item.EffectiveAt)
            .FirstOrDefaultAsync(cancellationToken);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(ToResponse(binding));
    }

    public async Task<OperationResult> SaveBindingAsync(Guid deviceId, BindingInput input, CancellationToken cancellationToken)
    {
        if (!TryRead(input, out double operatingValue, out double faultValue, out int validFor))
        {
            return OperationResult.Invalid;
        }

        if (!await database.Set<Device>().AnyAsync(device => device.Id == deviceId, cancellationToken))
        {
            return OperationResult.Missing;
        }

        Guid[] pointIds = [.. new[] { input.OperatingPointId, input.FaultPointId }.Distinct()];
        int signals = await database.Set<Point>().CountAsync(point => pointIds.Contains(point.Id)
            && !database.Set<EquipmentPoint>().Any(setting => setting.PointId == point.Id), cancellationToken);
        if (signals != pointIds.Length)
        {
            return OperationResult.Invalid;
        }

        DateTime effectiveAt = Now(clock);
        DateTime? last = await Bindings(database, deviceId).MaxAsync(binding => (DateTime?)binding.EffectiveAt, cancellationToken);
        if (last.HasValue && effectiveAt <= last.Value)
        {
            return OperationResult.Conflict;
        }

        ReliabilityBinding binding = new(deviceId, effectiveAt, input.OperatingPointId, operatingValue,
            input.FaultPointId, faultValue, validFor);
        database.Add(binding);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation })
        {
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(ToResponse(binding));
    }

    public async Task<OperationResult> ReportAsync(Guid deviceId, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        if (from >= to || to > clock.GetUtcNow())
        {
            return OperationResult.Invalid;
        }

        List<ReliabilityBinding> revisions = await Bindings(database, deviceId)
            .OrderBy(binding => binding.EffectiveAt).ToListAsync(cancellationToken);
        if (revisions.Count == 0)
        {
            return OperationResult.Missing;
        }

        ReliabilityReport total = await AccumulateAsync(database, revisions, from.UtcDateTime, to.UtcDateTime,
            cancellationToken);
        return OperationResult.Completed(ToReport(deviceId, null, from.UtcDateTime, to.UtcDateTime, total));
    }

    /// <summary>依生效時間排序的各版設定分段累計，只計查詢區間內的部分。</summary>
    public static async Task<ReliabilityReport> AccumulateAsync(ScadaDbContext database,
        IReadOnlyList<ReliabilityBinding> revisions, DateTime fromUtc, DateTime toUtc,
        CancellationToken cancellationToken)
    {
        TimeSpan operating = TimeSpan.Zero;
        TimeSpan overload = TimeSpan.Zero;
        TimeSpan offline = TimeSpan.Zero;
        List<ReliabilityInterval> intervals = [];
        for (int index = 0; index < revisions.Count; index++)
        {
            ReliabilityBinding binding = revisions[index];
            DateTime periodStart = binding.EffectiveAt > fromUtc ? binding.EffectiveAt : fromUtc;
            DateTime periodEnd = index + 1 < revisions.Count && revisions[index + 1].EffectiveAt < toUtc
                ? revisions[index + 1].EffectiveAt : toUtc;
            // 等待重新選擇點位的期間不累計
            if (periodEnd <= periodStart || ReliabilityBindingMaintenance.NeedsReselection(binding))
            {
                continue;
            }

            DateTime lookback = periodStart - TimeSpan.FromTicks(Math.Min(periodStart.Ticks,
                TimeSpan.FromSeconds(binding.ValidForSeconds).Ticks));
            List<PointSample> samples = await database.Set<PointSample>().AsNoTracking()
                .Where(sample => (sample.PointId == binding.OperatingPointId || sample.PointId == binding.FaultPointId)
                    && sample.SampledAt >= lookback && sample.SampledAt < periodEnd)
                .OrderBy(sample => sample.SampledAt).ToListAsync(cancellationToken);
            ReliabilityReport report = ReliabilityCalculation.Calculate(binding, periodStart, periodEnd,
                samples.Where(sample => sample.PointId == binding.OperatingPointId).ToArray(),
                samples.Where(sample => sample.PointId == binding.FaultPointId).ToArray());
            operating += report.Operating;
            overload += report.Overload;
            offline += report.Offline;
            intervals.AddRange(report.Intervals);
        }

        return new ReliabilityReport(operating, overload, offline, intervals);
    }

    public static object ToReport(Guid? deviceId, Guid? equipmentId, DateTime from, DateTime to,
        ReliabilityReport total) => new
        {
            deviceId,
            equipmentId,
            from,
            to,
            operatingSeconds = total.Operating.TotalSeconds,
            overloadSeconds = total.Overload.TotalSeconds,
            offlineSeconds = total.Offline.TotalSeconds,
            total.Percent,
            hasAccumulatedTime = total.Operating != TimeSpan.Zero || total.Overload != TimeSpan.Zero,
            total.Intervals,
        };
}
