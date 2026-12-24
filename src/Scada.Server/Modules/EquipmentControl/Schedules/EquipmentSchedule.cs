namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed record EquipmentSchedule(Guid PointId, double Value, DateTimeOffset FirstAt,
    bool Weekly, DateOnly[] Holidays, EquipmentControlKind Kind = EquipmentControlKind.Control)
{
    public DateTimeOffset? GetNext(DateTimeOffset? previous)
    {
        if (previous is null || previous < FirstAt)
        {
            return FirstAt;
        }

        return Weekly ? previous.Value.ToOffset(FirstAt.Offset).AddDays(7) : null;
    }

    public bool ShouldSkipHoliday(DateTimeOffset occurrence) =>
        Holidays.Contains(DateOnly.FromDateTime(occurrence.ToOffset(FirstAt.Offset).DateTime));

    public static bool IsMissed(DateTimeOffset occurrence, DateTimeOffset startedAt) => occurrence < startedAt;
}
