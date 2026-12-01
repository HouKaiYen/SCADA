using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Acquisition;

namespace Scada.Server.Modules.Reliability;

internal static class ReliabilityModule
{
    private sealed record BindingInput(Guid OperatingPointId, double? OperatingValue,
        Guid FaultPointId, double? FaultValue, int ValidForSeconds);

    public static void MapReliability(this WebApplication app)
    {
        RouteGroupBuilder endpoints = app.MapGroup("/api/reliability").RequireAuthorization();
        endpoints.MapGet("/devices", ListDevicesAsync);
        endpoints.MapGet("/devices/{deviceId:guid}/binding", GetBindingAsync);
        endpoints.MapPut("/devices/{deviceId:guid}/binding", SaveBindingAsync).RequireAuthorization(AccountsModule.Import);
        endpoints.MapGet("/devices/{deviceId:guid}/report", ReportAsync);
    }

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

    private static async Task<IResult> ListDevicesAsync(ScadaDbContext database, CancellationToken cancellationToken) =>
        Results.Ok(await database.Set<EquipmentData.Device>().AsNoTracking()
            .OrderBy(device => device.Name).ThenBy(device => device.Id)
            .Select(device => new { device.Id, device.Name, device.CategoryCode }).ToListAsync(cancellationToken));

    private static IQueryable<ReliabilityBinding> Bindings(ScadaDbContext database, Guid deviceId) =>
        database.Set<ReliabilityBinding>().AsNoTracking().Where(binding => binding.DeviceId == deviceId);

    private static async Task<IResult> GetBindingAsync(Guid deviceId, ScadaDbContext database,
        CancellationToken cancellationToken)
    {
        ReliabilityBinding? binding = await Bindings(database, deviceId).OrderByDescending(item => item.EffectiveAt)
            .FirstOrDefaultAsync(cancellationToken);
        return binding is null ? Results.NotFound() : Results.Ok(binding);
    }

    private static async Task<IResult> SaveBindingAsync(Guid deviceId, BindingInput input, ScadaDbContext database,
        TimeProvider clock, CancellationToken cancellationToken)
    {
        if (input.OperatingPointId == input.FaultPointId || input.ValidForSeconds is < 1 or > 86400
            || input.OperatingValue is not double operatingValue || !double.IsFinite(operatingValue)
            || input.FaultValue is not double faultValue || !double.IsFinite(faultValue))
        {
            return Results.BadRequest();
        }

        if (!await database.Set<EquipmentData.Device>().AnyAsync(device => device.Id == deviceId, cancellationToken))
        {
            return Results.NotFound();
        }

        int signals = await database.Set<EquipmentData.Point>().CountAsync(point =>
            point.Id == input.OperatingPointId || point.Id == input.FaultPointId, cancellationToken);
        if (signals != 2)
        {
            return Results.BadRequest();
        }

        DateTime current = clock.GetUtcNow().UtcDateTime;
        // PostgreSQL timestamps have microsecond precision.
        DateTime effectiveAt = current.AddTicks(-(current.Ticks % TimeSpan.TicksPerMicrosecond));
        DateTime? last = await Bindings(database, deviceId).MaxAsync(binding => (DateTime?)binding.EffectiveAt, cancellationToken);
        if (last.HasValue && effectiveAt <= last.Value)
        {
            return Results.Conflict();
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
            return Results.Conflict();
        }
        return Results.Ok(binding);
    }

    private static async Task<IResult> ReportAsync(Guid deviceId, DateTimeOffset from, DateTimeOffset to,
        ScadaDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (from >= to || to > clock.GetUtcNow())
        {
            return Results.BadRequest();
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
            return Results.NotFound();
        }

        TimeSpan operating = TimeSpan.Zero;
        TimeSpan faultOrMissing = TimeSpan.Zero;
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
            faultOrMissing += report.FaultOrMissing;
            intervals.AddRange(report.Intervals);
        }

        ReliabilityReport total = new(operating, faultOrMissing, intervals);
        return Results.Ok(new
        {
            deviceId,
            from = fromUtc,
            to = toUtc,
            operatingSeconds = operating.TotalSeconds,
            faultOrMissingSeconds = faultOrMissing.TotalSeconds,
            total.Percent,
            hasAccumulatedTime = operating != TimeSpan.Zero || faultOrMissing != TimeSpan.Zero,
            total.Intervals,
        });
    }
}
