namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed record InterlockCondition(Guid PointId, string Comparison, double Value);
internal sealed record InterlockAction(Guid PointId, double Value);
internal sealed record InterlockDefinition(bool MatchAll, InterlockCondition[] Conditions, InterlockAction[] Actions);

internal static class EquipmentInterlockEvaluation
{
    public static bool IsComparison(string? comparison) => comparison is
        "equal" or "notEqual" or "greaterThan" or "greaterOrEqual" or "lessThan" or "lessOrEqual";

    public static bool? Evaluate(InterlockCondition[] conditions, bool matchAll, IReadOnlyDictionary<Guid, double> values)
    {
        bool missing = false;
        foreach (InterlockCondition condition in conditions)
        {
            if (!values.TryGetValue(condition.PointId, out double actual))
            {
                missing = true;
                continue;
            }

            bool matches = condition.Comparison switch
            {
                "equal" => actual == condition.Value,
                "notEqual" => actual != condition.Value,
                "greaterThan" => actual > condition.Value,
                "greaterOrEqual" => actual >= condition.Value,
                "lessThan" => actual < condition.Value,
                "lessOrEqual" => actual <= condition.Value,
                _ => throw new InvalidOperationException("Unexpected interlock comparison.")
            };
            if (matches != matchAll)
            {
                return matches;
            }
        }

        return missing ? null : matchAll;
    }

    public static bool ShouldDispatch(bool previous, bool? current) => !previous && current == true;
}
