using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Sampling.Acquisition;

/// <summary>決定每個點位目前的讀值與品質，並交給警報、連動與畫面；何時讀取與存檔由呼叫端安排。</summary>
internal sealed class ReadingEvaluator(
    IPointReader reader, TimeProvider clock, SamplingProgress progress, CurrentReadings current, CommunicationHealth health,
    RawReadingCache rawReadings)
{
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

    /// <summary>每個點位目前的讀值，以及等待存檔的紀錄。</summary>
    public SampleLedger Ledger { get; } = new();

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    /// <summary>重讀設定後，決定哪些位址讀到相同的值也要處理。</summary>
    public void Load(SamplingPlan plan, IEnumerable<Guid> histories)
    {
        timed = [.. plan.Heartbeats.Keys, .. histories];
        timed.UnionWith(plan.Derived.Where(target => timed.Contains(target.PointId)).SelectMany(target => target.Sources).ToArray());
    }

    /// <summary>停止或恢復採集時，先前的讀取一律不沿用。</summary>
    public void ForgetReads() => latest.Clear();

    /// <summary>丟掉目前設定不再適用的讀值與通訊狀態。</summary>
    public void Forget(SamplingPlan settings, bool stopped)
    {
        rawReadings.Forget(settings.Addresses.Keys.ToHashSet());
        // 停止採集時通訊狀態未知，不沿用停止前的結果
        health.Forget(stopped ? [] : settings.ModuleIds);
        // 停用、刪除或改過設定的位址不沿用舊讀值
        foreach (Guid stale in latest.Where(item => !IsCurrent(settings, item.Value)).Select(item => item.Key).ToArray())
        {
            latest.Remove(stale);
        }
    }

    /// <summary>更新模擬點位與由其換算的點位；停止採集時標示為停用。</summary>
    public async Task EvaluateSimulatedAsync(SamplingPlan settings, bool stopped, CancellationToken cancellationToken)
    {
        foreach (SamplingPlan.SimulatedTarget target in settings.Simulated)
        {
            double? value = stopped ? null : await reader.ReadAsync(target.Address, cancellationToken);
            Ledger.Set(target.PointId, value, stopped ? PointSample.DisabledQuality : QualityOf(value), Now);
        }

        EvaluateDerived(settings, settings.Simulated.Select(target => target.PointId));
    }

    /// <summary>設定改變或停止採集後，重新決定全部點位的讀值。</summary>
    public void EvaluateAll(SamplingPlan settings, bool stopped)
    {
        waiting = [.. settings.Unlisted];
        foreach (SamplingPlan.AddressTarget target in settings.Addresses.Values)
        {
            if (stopped || !target.Enabled)
            {
                SetIfChanged(target.PointId, null, PointSample.DisabledQuality);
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
            if (Ledger.Latest.GetValueOrDefault(pointId) is not { } before || before.Value != value || before.Quality != quality)
            {
                Ledger.Set(pointId, value, quality, Now);
            }
        }
    }

    /// <summary>套用一條連線剛讀完的一輪，以及由其換算的點位。</summary>
    public void Evaluate(SamplingPlan settings, IReadOnlyList<AddressRead> reads, bool stopped)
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
                Ledger.Set(pointId, read.Value, QualityOf(read.Value), Now);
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
        IReadOnlyDictionary<Guid, PointSample> readings = Ledger.Latest;
        DecodedReading result = PointDecoder.Evaluate(target.Rule, readings);
        // 多位元組合不可判定時值與品質可能不變，但組合位元或來源品質變了仍要記一筆，畫面才會更新
        bool sourceChanged = target.Rule.Mode == PointDecodingMode.BitCombo && result.Value is null
            && target.Rule.Sources.Any(id => readings.TryGetValue(id, out PointSample? source)
                && source.SampledAt > readings.GetValueOrDefault(target.PointId)?.SampledAt);
        Ledger.Set(target.PointId, result.Value, result.Quality, Now, sourceChanged,
            PointDecoder.UndefinedCombination(target.Rule, readings));
    }

    /// <summary>讓警報與連動使用最新讀值，不等待存檔。</summary>
    public void Publish(SamplingPlan settings, bool due, bool stopped, DateTime planAsOf)
    {
        if (due)
        {
            Ledger.RecordMeasurements(Now);
        }

        IReadOnlyList<PointSample> changed = Ledger.TakeChanged();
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

    private static string QualityOf(double? value) => value.HasValue ? "good" : "communicationLost";

    private static bool IsCurrent(SamplingPlan settings, AddressRead read) =>
        settings.Addresses.TryGetValue(read.Target.PointId, out SamplingPlan.AddressTarget? own) && own.Enabled
        && (ReferenceEquals(own, read.Target) || own.Settings.Equals(read.Target.Settings));
}
