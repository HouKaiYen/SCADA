namespace Scada.Server.Modules.EquipmentControl.Interlocks;

internal sealed record InterlockCondition(Guid PointId, string Comparison, double Value);
internal sealed record InterlockAction(Guid PointId, double Value);
internal sealed record InterlockDefinition(bool MatchAll, InterlockCondition[] Conditions, InterlockAction[] Actions);

internal static class EquipmentInterlockEvaluation
{
    public static bool IsComparison(string? comparison) => comparison is
        "equal" or "notEqual" or "greaterThan" or "greaterOrEqual" or "lessThan" or "lessOrEqual";
}
