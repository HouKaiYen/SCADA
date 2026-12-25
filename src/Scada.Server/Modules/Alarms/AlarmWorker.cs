using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms;

internal sealed partial class AlarmWorker(
    IServiceScopeFactory scopes, TimeProvider clock, IRealtimeUpdates updates, ISamplingProgress sampling,
    IRunPermit permit, ILogger<AlarmWorker> logger) : BackgroundService
{
    private sealed record Reading(AlarmSource Source, bool Enabled, PointSample? Latest, bool Armed = true);

    private AlarmSourceSettling settling = new();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            if (!permit.Allowed)
            {
                // 停止期間的讀值不更新；恢復後等新的一輪採集才判斷，避免把停止當成通訊中斷
                settling = new();
                continue;
            }

            try
            {
                await EvaluateAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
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
        // 先取得進度再查讀值：查到的讀值一定不早於這一輪
        SamplingRound? lastRound = sampling.LastRound;
        List<Reading> stored = await (
            from source in database.Set<AlarmSource>()
            join point in database.Set<Point>() on source.PointId equals point.Id
            select new Reading(source, point.Enabled, samples.Where(sample => sample.PointId == point.Id)
                .OrderByDescending(sample => sample.SampledAt).FirstOrDefault(),
                // 沒有保存值時視為開啟
                !database.Set<PointArming>().Any(arming => arming.PointId == point.Id && !arming.Armed)))
            .AsNoTracking().ToListAsync(cancellationToken);
        HashSet<Guid> generated = [.. await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null)
            .Select(rule => rule.Id).ToListAsync(cancellationToken)];
        HashSet<Guid> groups = [.. await database.Set<AlarmGroup>().Select(group => group.RuleId)
            .ToListAsync(cancellationToken)];
        Dictionary<Guid, Reading> byPoint = stored.DistinctBy(item => item.Source.PointId)
            .ToDictionary(item => item.Source.PointId);
        // 群組的來源由規則同步步驟寫好，不再與單點規則合併
        AlarmSource[] configured = [.. stored.Select(item => item.Source)];
        Reading[] readings = [.. EffectiveSources([.. configured.Where(source => !groups.Contains(source.RuleId))], generated)
            .Concat(configured.Where(source => groups.Contains(source.RuleId)))
            .Select(source => byPoint[source.PointId] with { Source = source })];
        DbSet<AlarmEvent> alarms = database.Set<AlarmEvent>();
        Dictionary<Guid, AlarmEvent> active = await alarms.Where(item => item.RecoveredAt == null && item.RuleId != null)
            .ToDictionaryAsync(item => item.RuleId!.Value, cancellationToken);
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        settling.Observe(stored.Select(item => item.Source), timestamp);

        List<AlarmSnapshots.Raise> raises = [];
        List<Guid> recovered = [];
        List<Guid> raised = [];
        Dictionary<Guid, (bool Incomplete, Guid[] Triggered)> raisedFlags = [];
        foreach (IGrouping<Guid, Reading> group in readings.GroupBy(item => item.Source.RuleId))
        {
            // 來源剛變更（例如改了訊號反向）：讀值可能還是舊設定算的，這一輪維持目前狀態
            if (!group.All(item => settling.IsSettled(item.Source.PointId, lastRound?.StartedAtFor(item.Source.PointId)))) continue;

            // 警報開關關閉的來源不判斷：不觸發，既有警報因沒有觸發來源而恢復；其讀值是否有效也不影響
            Guid[] triggered = group.Where(item => !IsDisarmed(item.Source, item.Armed) && IsValid(item) && Matches(item.Source, item.Latest!.Value!.Value))
                .Select(item => item.Source.PointId).Distinct().Order().ToArray();
            bool incomplete = group.Any(item => !IsDisarmed(item.Source, item.Armed) && !IsValid(item));
            if (!active.TryGetValue(group.Key, out AlarmEvent? existing))
            {
                if (triggered.Length > 0)
                {
                    Reading[] matched = [.. group.Where(item => triggered.Contains(item.Source.PointId)
                            && IsValid(item) && Matches(item.Source, item.Latest!.Value!.Value))
                        .DistinctBy(item => item.Source.PointId).OrderBy(item => item.Source.PointId)];
                    raises.Add(new AlarmSnapshots.Raise(group.Key, [.. matched.Select(item => item.Source)],
                        matched.ToDictionary(item => item.Source.PointId, item => item.Latest?.Value)));
                    raisedFlags[group.Key] = (incomplete, triggered);
                }
                continue;
            }

            existing.Incomplete = incomplete;
            if (!incomplete && triggered.Length == 0)
            {
                existing.RecoveredAt = timestamp < existing.RaisedAt ? existing.RaisedAt : timestamp;
                recovered.Add(existing.Id);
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

        // 沒有任何成員可判斷的群組（成員刪除或全部關閉警報）：進行中的警報復歸
        foreach (AlarmEvent orphan in active.Where(item => groups.Contains(item.Key)
            && readings.All(reading => reading.Source.RuleId != item.Key)).Select(item => item.Value))
        {
            orphan.Incomplete = false;
            orphan.RecoveredAt = timestamp < orphan.RaisedAt ? orphan.RaisedAt : timestamp;
            recovered.Add(orphan.Id);
        }

        foreach (AlarmEvent created in (await AlarmSnapshots.BuildAsync(database, raises, timestamp, cancellationToken)).Values)
        {
            (bool incomplete, Guid[] triggered) = raisedFlags[created.RuleId!.Value];
            created.Incomplete = incomplete;
            created.TriggeredPointIds = triggered;
            alarms.Add(created);
            raised.Add(created.Id);
        }

        if (await database.SaveChangesAsync(cancellationToken) > 0)
        {
            await updates.AlarmsChangedAsync();
            await updates.AlarmEventsAsync([
                .. await AlarmPushes.LoadAsync(database, raised, "raised", cancellationToken),
                .. await AlarmPushes.LoadAsync(database, recovered, "recovered", cancellationToken)]);
        }
    }

    /// <summary>
    /// 實際判斷用的來源：點位加入警報群組（非點位產生的規則）後，改以該點位自己的警報條件併入群組規則，
    /// 單點規則不再判斷；點位沒有警報設定時沿用群組來源的警報值。離開群組時自動恢復單點規則。
    /// </summary>
    internal static IReadOnlyList<AlarmSource> EffectiveSources(IReadOnlyList<AlarmSource> sources,
        IReadOnlySet<Guid> generatedRuleIds)
    {
        ILookup<Guid, AlarmSource> own = sources.Where(source => generatedRuleIds.Contains(source.RuleId))
            .ToLookup(source => source.PointId);
        HashSet<Guid> members = [.. sources.Where(source => !generatedRuleIds.Contains(source.RuleId))
            .Select(source => source.PointId).Where(own.Contains)];
        return [.. sources.SelectMany(source => generatedRuleIds.Contains(source.RuleId)
            ? members.Contains(source.PointId) ? [] : [source]
            : own.Contains(source.PointId) ? own[source.PointId].Select(item => item with { RuleId = source.RuleId }) : [source])];
    }

    /// <summary>提供警報開關的來源在開關關閉時不產生警報；沒有提供開關的來源不受保存的開關狀態影響。</summary>
    internal static bool IsDisarmed(AlarmSource source, bool armed) => source.HasArming && !armed;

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
