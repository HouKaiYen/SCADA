using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Reliability;

internal sealed class ReliabilityService(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record BindingInput(Guid OperatingPointId, double? OperatingValue,
        Guid FaultPointId, double? FaultValue, int ValidForSeconds);

    public static async Task<IReadOnlyDictionary<Guid, TimeSpan>> HeartbeatIntervalsAsync(ScadaDbContext database,
        CancellationToken cancellationToken)
    {
        DbSet<ReliabilityBinding> bindings = database.Set<ReliabilityBinding>();
        List<ReliabilityBinding> latest = await bindings.AsNoTracking().Where(binding => !bindings.Any(other =>
            other.DeviceId == binding.DeviceId && other.EffectiveAt > binding.EffectiveAt)).ToListAsync(cancellationToken);
        return latest.SelectMany(binding => new[]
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
        database.Set<ReliabilityBinding>().AsNoTracking().Where(binding => binding.DeviceId == deviceId);

    public async Task<OperationResult> GetBindingAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        ReliabilityBinding? binding = await Bindings(database, deviceId).OrderByDescending(item => item.EffectiveAt)
            .FirstOrDefaultAsync(cancellationToken);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(ToResponse(binding));
    }

    public async Task<OperationResult> SaveBindingAsync(Guid deviceId, BindingInput input, CancellationToken cancellationToken)
    {
        if (input.OperatingPointId == input.FaultPointId || input.ValidForSeconds is < 1 or > 86400
            || input.OperatingValue is not double operatingValue || !double.IsFinite(operatingValue)
            || input.FaultValue is not double faultValue || !double.IsFinite(faultValue))
        {
            return OperationResult.Invalid;
        }

        if (!await database.Set<Device>().AnyAsync(device => device.Id == deviceId, cancellationToken))
        {
            return OperationResult.Missing;
        }

        int signals = await database.Set<Point>().CountAsync(point =>
            point.Id == input.OperatingPointId || point.Id == input.FaultPointId, cancellationToken);
        if (signals != 2)
        {
            return OperationResult.Invalid;
        }

        DateTime current = clock.GetUtcNow().UtcDateTime;
        // PostgreSQL timestamps have microsecond precision.
        DateTime effectiveAt = current.AddTicks(-(current.Ticks % TimeSpan.TicksPerMicrosecond));
        DateTime? last = await Bindings(database, deviceId).MaxAsync(binding => (DateTime?)binding.EffectiveAt, cancellationToken);
        if (last.HasValue && effectiveAt <= last.Value)
        {
            return OperationResult.Conflict;
        }

        ReliabilityBinding binding = new(deviceId, effectiveAt, input.OperatingPointId, operatingValue,
            input.FaultPointId, faultValue, input.ValidForSeconds);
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

        DateTime fromUtc = from.UtcDateTime;
        DateTime toUtc = to.UtcDateTime;
        IQueryable<ReliabilityBinding> available = Bindings(database, deviceId).Where(binding => binding.EffectiveAt < toUtc);
        List<ReliabilityBinding> revisions = await available.Where(binding => binding.EffectiveAt > fromUtc)
            .OrderBy(binding => binding.EffectiveAt).ToListAsync(cancellationToken);
        ReliabilityBinding? preceding = await available.Where(binding => binding.EffectiveAt <= fromUtc)
            .OrderByDescending(binding => binding.EffectiveAt).FirstOrDefaultAsync(cancellationToken);
        if (preceding is not null)
        {
            revisions.Insert(0, preceding);
        }
        if (revisions.Count == 0 && !await Bindings(database, deviceId).AnyAsync(cancellationToken))
        {
            return OperationResult.Missing;
        }

        TimeSpan operating = TimeSpan.Zero;
        TimeSpan overload = TimeSpan.Zero;
        TimeSpan offline = TimeSpan.Zero;
        List<ReliabilityInterval> intervals = [];
        for (int index = 0; index < revisions.Count; index++)
        {
            ReliabilityBinding binding = revisions[index];
            DateTime periodStart = binding.EffectiveAt > fromUtc ? binding.EffectiveAt : fromUtc;
            DateTime periodEnd = index + 1 < revisions.Count ? revisions[index + 1].EffectiveAt : toUtc;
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

        ReliabilityReport total = new(operating, overload, offline, intervals);
        return OperationResult.Completed(new
        {
            deviceId,
            from = fromUtc,
            to = toUtc,
            operatingSeconds = operating.TotalSeconds,
            overloadSeconds = overload.TotalSeconds,
            offlineSeconds = offline.TotalSeconds,
            total.Percent,
            hasAccumulatedTime = operating != TimeSpan.Zero || overload != TimeSpan.Zero,
            total.Intervals,
        });
    }
}
