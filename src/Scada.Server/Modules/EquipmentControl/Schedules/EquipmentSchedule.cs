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

    /// <summary>from（含）之後第一個不是假日例外的時間點；單次排程已過或遇假日時沒有下一次。</summary>
    public DateTimeOffset? GetUpcoming(DateTimeOffset from)
    {
        DateTimeOffset occurrence = FirstAt;
        if (occurrence < from)
        {
            if (!Weekly)
            {
                return null;
            }

            long week = TimeSpan.FromDays(7).Ticks;
            occurrence = occurrence.AddTicks(((from - occurrence).Ticks + week - 1) / week * week);
        }

        while (ShouldSkipHoliday(occurrence))
        {
            if (!Weekly)
            {
                return null;
            }

            occurrence = occurrence.AddDays(7);
        }

        return occurrence;
    }

    public bool ShouldSkipHoliday(DateTimeOffset occurrence) =>
        Holidays.Contains(DateOnly.FromDateTime(occurrence.ToOffset(FirstAt.Offset).DateTime));

    public static bool IsMissed(DateTimeOffset occurrence, DateTimeOffset startedAt) => occurrence < startedAt;
}
