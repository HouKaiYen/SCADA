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

    // Each batch contains conflicting commands for one device that have not been dispatched.
    public EquipmentCommandDecision ResolveConflict(IReadOnlyList<PendingEquipmentCommand> pending)
    {
        ArgumentOutOfRangeException.ThrowIfZero(pending.Count);
        PendingEquipmentCommand selected = pending.MinBy(command => (Rank(command.Source), command.AcceptanceOrder))!;
        return new EquipmentCommandDecision(selected, pending.Where(command => command.CommandId != selected.CommandId).ToArray());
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

internal sealed record PendingEquipmentCommand(Guid CommandId, EquipmentCommandSource Source, long AcceptanceOrder);

internal sealed record EquipmentCommandDecision(PendingEquipmentCommand Selected, IReadOnlyList<PendingEquipmentCommand> Superseded);
