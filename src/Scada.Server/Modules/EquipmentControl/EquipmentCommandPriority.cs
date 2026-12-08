namespace Scada.Server.Modules.EquipmentControl;

internal sealed class EquipmentCommandPriority
{
    private readonly EquipmentCommandSource[] order;

    public static EquipmentCommandPriority Default { get; } = new(
        EquipmentCommandSource.Interlock, EquipmentCommandSource.Manual, EquipmentCommandSource.Schedule);

    public EquipmentCommandPriority(EquipmentCommandSource first, EquipmentCommandSource second, EquipmentCommandSource third)
    {
        order = [first, second, third];
        if (order.Distinct().Count() != order.Length || order.Any(source => !Enum.IsDefined(source)))
        {
            throw new ArgumentException("Set a unique priority for each equipment command source.");
        }
    }

    // Each batch contains pending commands for the device to which this priority applies.
    public EquipmentCommandDecision ResolveConflict(IReadOnlyList<PendingEquipmentCommand> pending)
    {
        Dictionary<Guid, double> selectedValues = new();
        foreach (IGrouping<Guid, PendingEquipmentCommand> point in pending.GroupBy(command => command.PointId))
        {
            PendingEquipmentCommand selected = point.MinBy(command => (Rank(command.Source), command.AcceptanceOrder))!;
            selectedValues.Add(point.Key, selected.Value);
        }

        List<PendingEquipmentCommand> eligible = [];
        List<PendingEquipmentCommand> superseded = [];
        foreach (PendingEquipmentCommand command in pending.OrderBy(command => command.AcceptanceOrder))
        {
            if (command.Value.Equals(selectedValues[command.PointId]))
            {
                eligible.Add(command);
            }
            else
            {
                superseded.Add(command);
            }
        }

        return new EquipmentCommandDecision(eligible, superseded);
    }

    private int Rank(EquipmentCommandSource source)
    {
        int rank = Array.IndexOf(order, source);
        return rank >= 0 ? rank : throw new ArgumentOutOfRangeException(nameof(source));
    }
}

internal enum EquipmentCommandSource
{
    Interlock,
    Manual,
    Schedule
}

internal sealed record PendingEquipmentCommand(Guid CommandId, Guid PointId, double Value, EquipmentCommandSource Source, long AcceptanceOrder);

internal sealed record EquipmentCommandDecision(IReadOnlyList<PendingEquipmentCommand> Eligible,
    IReadOnlyList<PendingEquipmentCommand> Superseded);
