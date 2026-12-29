using Scada.Server.Modules.Alarms.LiveAlarms;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Database.Changes;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 每完成一輪採集就以記憶體中的讀值判斷全部警報，只有結果改變時才讀寫警報事件；設定只在變更時重讀。
/// 停止採集期間不判斷，恢復後等新的一輪採集，避免把停止當成通訊中斷。
/// 判斷哪些來源參與、讀值是否有效與條件是否成立的靜態方法不讀寫資料庫。
/// </summary>
internal sealed partial class AlarmWorker(
    IServiceScopeFactory scopes, TimeProvider clock, IRealtimeUpdates updates, ISamplingProgress sampling,
    CurrentReadings readings, ILogger<AlarmWorker> logger) : BackgroundService
{
    /// <summary>一個實際判斷的來源；Armed 為警報開關，沒有保存值時視為開啟。</summary>
    internal sealed record Input(AlarmSource Source, bool Enabled, bool Armed);

    /// <summary>一條規則的判斷結果。</summary>
    internal sealed record Outcome(bool Incomplete, Guid[] Triggered)
    {
        public bool Same(Outcome? other) =>
            other is not null && Incomplete == other.Incomplete && Triggered.SequenceEqual(other.Triggered);
    }

    private sealed record Settings(IReadOnlyList<AlarmSource> Sources, Guid[] PointIds, ILookup<Guid, Input> Rules, HashSet<Guid> Groups);

    private readonly DataWatch watch = new(clock);
    private readonly ReadingWatch inputs = new(readings, clock, DataWatch.FullCheck);
    private readonly AlarmSourceSettling settling = new();
    private Settings? settings;

    /// <summary>各規則已存檔的判斷結果；不在其中的規則要與警報事件重新比對。</summary>
    private readonly Dictionary<Guid, Outcome> applied = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            Task next = sampling.NextRound;
            try
            {
                await EvaluateAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                watch.Reset();
                inputs.Reset();
                LogEvaluateFailed(logger, error);
            }

            // 沒有新的一輪採集時仍定期檢查
            await next.WaitAsync(DataWatch.FullCheck, clock, stoppingToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    private async Task EvaluateAsync(CancellationToken cancellationToken)
    {
        // 先取得進度再取讀值：取到的讀值一定不早於這一輪
        if (sampling.LastRound is not { } lastRound)
        {
            return;
        }

        if (settings is not null && inputs.IsUnchanged(lastRound, settings.PointIds))
        {
            return;
        }

        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        DataChanges changes = await watch.CheckAsync(database, cancellationToken);
        if (changes.Settings || settings is null)
        {
            applied.Clear();
            settings = await LoadAsync(database, cancellationToken);
            settling.Observe(settings.Sources, clock.GetUtcNow().UtcDateTime);
        }

        inputs.Judged(lastRound, settings.PointIds);
        IReadOnlyDictionary<Guid, PointSample> latest = readings.Of(settings.PointIds);
        if (sampling.LastRound is null)
        {
            // 取讀值期間停止採集：讀值可能已改成停用
            return;
        }

        Dictionary<Guid, Outcome> changed = [];
        foreach (IGrouping<Guid, Input> rule in settings.Rules)
        {
            // 來源剛變更（例如改了訊號反向）：讀值可能還是舊設定算的，這一輪維持目前狀態
            if (rule.All(input => settling.IsSettled(input.Source.PointId, lastRound.StartedAtFor(input.Source.PointId)))
                && Judge(rule, latest) is var outcome && !outcome.Same(applied.GetValueOrDefault(rule.Key)))
            {
                changed[rule.Key] = outcome;
            }
        }

        if (changed.Count > 0 || changes.Settings)
        {
            await ApplyAsync(database, settings, changed, latest, changes.Settings, cancellationToken);
        }
    }

    private static async Task<Settings> LoadAsync(ScadaDbContext database, CancellationToken cancellationToken)
    {
        List<Input> stored = await (
            from source in database.Set<AlarmSource>()
            join point in database.Set<Point>() on source.PointId equals point.Id
            select new Input(source, point.Enabled,
                !database.Set<PointArming>().Any(arming => arming.PointId == point.Id && !arming.Armed)))
            .AsNoTracking().ToListAsync(cancellationToken);
        HashSet<Guid> generated = [.. await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null)
            .Select(rule => rule.Id).ToListAsync(cancellationToken)];
        HashSet<Guid> groups = [.. await database.Set<AlarmGroup>().Select(group => group.RuleId)
            .ToListAsync(cancellationToken)];
        Dictionary<Guid, Input> byPoint = stored.DistinctBy(item => item.Source.PointId)
            .ToDictionary(item => item.Source.PointId);
        // 群組的來源由規則同步步驟寫好，不再與單點規則合併
        AlarmSource[] configured = [.. stored.Select(item => item.Source)];
        return new Settings(configured, [.. byPoint.Keys],
            EffectiveSources([.. configured.Where(source => !groups.Contains(source.RuleId))], generated)
                .Concat(configured.Where(source => groups.Contains(source.RuleId)))
                .Select(source => byPoint[source.PointId] with { Source = source })
                .ToLookup(input => input.Source.RuleId),
            groups);
    }

    /// <summary>把改變的判斷結果寫入警報事件；設定剛重讀時一併處理失去全部來源的群組。</summary>
    private async Task ApplyAsync(ScadaDbContext database, Settings settings, Dictionary<Guid, Outcome> changed,
        IReadOnlyDictionary<Guid, PointSample> latest, bool reloaded, CancellationToken cancellationToken)
    {
        DbSet<AlarmEvent> alarms = database.Set<AlarmEvent>();
        IQueryable<AlarmEvent> open = alarms.Where(item => item.RecoveredAt == null && item.RuleId != null);
        Dictionary<Guid, AlarmEvent> active = await (reloaded ? open : open.Where(item => changed.Keys.Contains(item.RuleId!.Value)))
            .ToDictionaryAsync(item => item.RuleId!.Value, cancellationToken);
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        List<AlarmSnapshots.Raise> raises = [];
        List<Guid> recovered = [];
        List<Guid> raised = [];
        foreach ((Guid ruleId, Outcome outcome) in changed)
        {
            if (!active.TryGetValue(ruleId, out AlarmEvent? existing))
            {
                if (outcome.Triggered.Length > 0)
                {
                    AlarmSource[] matched = [.. settings.Rules[ruleId].Where(input => IsTriggered(input, latest))
                        .Select(input => input.Source).DistinctBy(source => source.PointId).OrderBy(source => source.PointId)];
                    raises.Add(new AlarmSnapshots.Raise(ruleId, matched,
                        matched.ToDictionary(source => source.PointId, source => latest[source.PointId].Value)));
                }
                continue;
            }

            existing.Incomplete = outcome.Incomplete;
            if (!outcome.Incomplete && outcome.Triggered.Length == 0)
            {
                Recover(existing);
                continue;
            }

            Guid[] sources = [.. existing.TriggeredPointIds.Union(outcome.Triggered).Order()];
            if (!sources.SequenceEqual(existing.TriggeredPointIds))
            {
                existing.TriggeredPointIds = sources;
            }
        }

        // 沒有任何成員可判斷的群組（成員刪除或全部關閉警報）：進行中的警報復歸
        foreach (AlarmEvent orphan in active.Values.Where(item => settings.Groups.Contains(item.RuleId!.Value)
            && !settings.Rules.Contains(item.RuleId!.Value)))
        {
            orphan.Incomplete = false;
            Recover(orphan);
        }

        foreach (AlarmEvent created in (await AlarmSnapshots.BuildAsync(database, raises, timestamp, cancellationToken)).Values)
        {
            Outcome outcome = changed[created.RuleId!.Value];
            created.Incomplete = outcome.Incomplete;
            created.TriggeredPointIds = outcome.Triggered;
            alarms.Add(created);
            raised.Add(created.Id);
        }

        bool saved = await database.SaveChangesAsync(cancellationToken) > 0;
        foreach ((Guid ruleId, Outcome outcome) in changed)
        {
            applied[ruleId] = outcome;
        }

        if (saved)
        {
            await updates.AlarmsChangedAsync();
            await updates.AlarmEventsAsync([
                .. await AlarmPushes.LoadAsync(database, raised, "raised", cancellationToken),
                .. await AlarmPushes.LoadAsync(database, recovered, "recovered", cancellationToken)]);
        }

        void Recover(AlarmEvent alarm)
        {
            alarm.RecoveredAt = AlarmOccurrences.RecoveryTime(timestamp, alarm.RaisedAt);
            recovered.Add(alarm.Id);
        }
    }

    /// <summary>警報開關關閉的來源不判斷：不觸發，既有警報因沒有觸發來源而恢復；其讀值是否有效也不影響。</summary>
    internal static Outcome Judge(IEnumerable<Input> rule, IReadOnlyDictionary<Guid, PointSample> latest)
    {
        Input[] judged = [.. rule.Where(input => !IsDisarmed(input.Source, input.Armed))];
        return new Outcome(judged.Any(input => !IsValid(input, latest.GetValueOrDefault(input.Source.PointId))),
            [.. judged.Where(input => IsTriggered(input, latest)).Select(input => input.Source.PointId).Distinct().Order()]);
    }

    internal static bool IsTriggered(Input input, IReadOnlyDictionary<Guid, PointSample> latest) =>
        latest.GetValueOrDefault(input.Source.PointId) is { Value: double value } sample
        && !IsDisarmed(input.Source, input.Armed) && IsValid(input, sample) && Matches(input.Source, value);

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

    private static bool IsValid(Input input, PointSample? latest) =>
        input.Enabled && latest is { Quality: "good", Value: not null };

    [LoggerMessage(Level = LogLevel.Warning, Message = "Unable to evaluate SCADA alarms.")]
    private static partial void LogEvaluateFailed(ILogger logger, Exception error);
}

/// <summary>
/// 判斷點位的警報來源是否已可判斷：點位的來源建立或重建（點位設定變更）後，要等一輪在「首次看到變更之後」才開始的採集完成，
/// 最新讀值才確定是依新設定算出；在那之前沿用警報目前狀態，不發生也不恢復。
/// 以首次看到的時間而非資料庫時間比較，避免交易尚未提交時開始的那一輪仍讀到舊設定。
/// 以點位為單位：同一點位的多個來源（例如多狀態代碼）取最新的變更時間。
/// </summary>
internal sealed class AlarmSourceSettling
{
    private Dictionary<Guid, (DateTime ChangedAt, DateTime FirstSeen)> seen = [];

    /// <summary>記錄這次讀到的全部來源；不在其中的點位一併忘記。</summary>
    public void Observe(IEnumerable<AlarmSource> sources, DateTime now)
    {
        Dictionary<Guid, (DateTime, DateTime)> next = [];
        foreach (IGrouping<Guid, AlarmSource> point in sources.GroupBy(source => source.PointId))
        {
            DateTime changedAt = point.Max(source => source.ChangedAt);
            next[point.Key] = seen.TryGetValue(point.Key, out (DateTime ChangedAt, DateTime FirstSeen) entry)
                && entry.ChangedAt == changedAt ? entry : (changedAt, now);
        }
        seen = next;
    }

    public bool IsSettled(Guid pointId, DateTime? lastRoundStartedAt) =>
        seen.TryGetValue(pointId, out (DateTime ChangedAt, DateTime FirstSeen) entry) && lastRoundStartedAt > entry.FirstSeen;
}
