using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms;

internal sealed partial class AlarmWorker(
    IServiceScopeFactory scopes, TimeProvider clock, IRealtimeUpdates updates, ILogger<AlarmWorker> logger) : BackgroundService
{
    private sealed record Reading(AlarmSource Source, bool Enabled, PointSample? Latest);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await EvaluateAsync(stoppingToken);
            }
            catch (Exception error) when (error is NpgsqlException or DbUpdateException)
            {
                LogEvaluateFailed(logger, error);
            }
        }
    }

    private async Task EvaluateAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DbSet<PointSample> samples = database.Set<PointSample>();
        List<Reading> readings = await (
            from source in database.Set<AlarmSource>()
            join point in database.Set<Point>() on source.PointId equals point.Id
            select new Reading(source, point.Enabled, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault()))
            .AsNoTracking().ToListAsync(cancellationToken);
        DbSet<AlarmEvent> alarms = database.Set<AlarmEvent>();
        Dictionary<Guid, AlarmEvent> active = await alarms.Where(item => item.RecoveredAt == null)
            .ToDictionaryAsync(item => item.RuleId, cancellationToken);
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;

        foreach (IGrouping<Guid, Reading> group in readings.GroupBy(item => item.Source.RuleId))
        {
            Guid[] triggered = group.Where(item => IsValid(item) && Matches(item.Source, item.Latest!.Value!.Value))
                .Select(item => item.Source.PointId).Order().ToArray();
            bool incomplete = group.Any(item => !IsValid(item));
            if (!active.TryGetValue(group.Key, out AlarmEvent? existing))
            {
                if (triggered.Length > 0)
                {
                    alarms.Add(new AlarmEvent
                    {
                        Id = Guid.NewGuid(),
                        RuleId = group.Key,
                        RaisedAt = timestamp,
                        Incomplete = incomplete,
                        TriggeredPointIds = triggered
                    });
                }
                continue;
            }

            existing.Incomplete = incomplete;
            if (!incomplete && triggered.Length == 0)
            {
                existing.RecoveredAt = timestamp < existing.RaisedAt ? existing.RaisedAt : timestamp;
            }
            else
            {
                Guid[] sources = existing.TriggeredPointIds.Union(triggered).Order().ToArray();
                if (!sources.SequenceEqual(existing.TriggeredPointIds))
                {
                    existing.TriggeredPointIds = sources;
                }
            }
        }

        if (await database.SaveChangesAsync(cancellationToken) > 0)
        {
            await updates.AlarmsChangedAsync();
        }
    }

    /// <summary>來源條件是否成立：equals 比對 ActiveValue，above／below 比對門檻。</summary>
    internal static bool Matches(AlarmSource source, double value) => source.Condition switch
    {
        "above" => source.Threshold is double limit && value > limit,
        "below" => source.Threshold is double limit && value < limit,
        _ => value == source.ActiveValue
    };

    private static bool IsValid(Reading reading) =>
        reading.Enabled && reading.Latest is { Quality: "good", Value: not null };

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to evaluate SCADA alarms.")]
    private static partial void LogEvaluateFailed(ILogger logger, Exception error);
}
