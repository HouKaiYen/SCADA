using Scada.Server.Modules.EquipmentControl;

internal static class EquipmentCommandPriorityScenarios
{
    public static void Run()
    {
        Guid schedule = Guid.NewGuid();
        Guid manual = Guid.NewGuid();
        Guid firstRule = Guid.NewGuid();
        Guid laterRule = Guid.NewGuid();
        PendingEquipmentCommand[] pending =
        [
            new(laterRule, EquipmentCommandSource.Interlock, 4),
            new(schedule, EquipmentCommandSource.Schedule, 1),
            new(firstRule, EquipmentCommandSource.Interlock, 3),
            new(manual, EquipmentCommandSource.Manual, 2)
        ];

        EquipmentCommandDecision normal = EquipmentCommandPriority.Default.ResolveConflict(pending);
        Expect(normal.Selected.CommandId == firstRule, "Default order should select the first accepted interlock.");
        Expect(normal.Superseded.Select(command => command.CommandId).ToHashSet().SetEquals([schedule, manual, laterRule]),
            "All displaced commands must be identifiable for audit.");

        EquipmentCommandPriority custom = new(EquipmentCommandSource.Manual, EquipmentCommandSource.Interlock,
            EquipmentCommandSource.Schedule);
        Expect(custom.ResolveConflict(pending).Selected.CommandId == manual, "The device override should select the manual command.");
        Expect(EquipmentCommandPriority.Default.ResolveConflict(pending).Selected.CommandId == firstRule,
            "The override must not change another device's default order.");
        Expect(EquipmentCommandPriority.Default.ResolveConflict([pending[1], pending[3]]).Selected.CommandId == manual,
            "A manual command must take precedence over a schedule under the default order.");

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
