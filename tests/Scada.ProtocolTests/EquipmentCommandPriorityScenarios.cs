using Scada.Server.Modules.EquipmentControl;

internal static class EquipmentCommandPriorityScenarios
{
    public static void Run()
    {
        Guid schedule = Guid.NewGuid();
        Guid manual = Guid.NewGuid();
        Guid firstRule = Guid.NewGuid();
        Guid laterRule = Guid.NewGuid();
        Guid runPoint = Guid.NewGuid();
        Guid speedPoint = Guid.NewGuid();
        Guid sameValue = Guid.NewGuid();
        Guid otherPoint = Guid.NewGuid();
        PendingEquipmentCommand[] pending =
        [
            new(laterRule, runPoint, 0, EquipmentCommandSource.Interlock, 4),
            new(schedule, runPoint, 0, EquipmentCommandSource.Schedule, 1),
            new(firstRule, runPoint, 1, EquipmentCommandSource.Interlock, 3),
            new(manual, runPoint, 2, EquipmentCommandSource.Manual, 2),
            new(sameValue, runPoint, 1, EquipmentCommandSource.Schedule, 5),
            new(otherPoint, speedPoint, 60, EquipmentCommandSource.Schedule, 6)
        ];

        EquipmentCommandDecision normal = EquipmentCommandPriority.Default.ResolveConflict(pending);
        Expect(normal.Eligible.Select(command => command.CommandId).SequenceEqual([firstRule, sameValue, otherPoint]),
            "The first accepted interlock decides the value. Same-value commands and other points remain eligible.");
        Expect(normal.Superseded.Select(command => command.CommandId).ToHashSet().SetEquals([schedule, manual, laterRule]),
            "All displaced commands must be identifiable for audit.");

        EquipmentCommandPriority custom = new(EquipmentCommandSource.Manual, EquipmentCommandSource.Interlock,
            EquipmentCommandSource.Schedule);
        Expect(custom.ResolveConflict(pending).Eligible.Select(command => command.CommandId).SequenceEqual([manual, otherPoint]),
            "The device override should select the manual value and leave the other point eligible.");
        Expect(EquipmentCommandPriority.Default.ResolveConflict(pending).Eligible[0].CommandId == firstRule,
            "The override must not change another device's default order.");
        Expect(EquipmentCommandPriority.Default.ResolveConflict([pending[1], pending[3]]).Eligible.Single().CommandId == manual,
            "A manual command must take precedence over a schedule under the default order.");
        Expect(EquipmentCommandPriority.Default.ResolveConflict([]).Eligible.Count == 0, "An empty batch has no eligible commands.");

        try
        {
            _ = new EquipmentCommandPriority(EquipmentCommandSource.Manual, EquipmentCommandSource.Manual,
                EquipmentCommandSource.Schedule);
            throw new InvalidOperationException("Duplicate priority sources should be rejected.");
        }
        catch (ArgumentException)
        {
        }

        Console.WriteLine("PASS: equipment-control / default order, device override, acceptance order and displaced commands");
    }

    private static void Expect(bool condition, string message)
    {
        if (!condition)
        {
            throw new InvalidOperationException(message);
        }
    }
}
