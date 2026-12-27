using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>警報判斷的純規則：哪些來源參與判斷、讀值是否有效、條件是否成立。不讀寫資料庫。</summary>
internal static class AlarmEvaluation
{
    /// <summary>一個實際判斷的來源；Armed 為警報開關，沒有保存值時視為開啟。</summary>
    internal sealed record Input(AlarmSource Source, bool Enabled, bool Armed);

    /// <summary>一條規則的判斷結果。</summary>
    internal sealed record Outcome(bool Incomplete, Guid[] Triggered)
    {
        public bool Same(Outcome? other) =>
            other is not null && Incomplete == other.Incomplete && Triggered.SequenceEqual(other.Triggered);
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
}
