
using Scada.Server.Modules.EquipmentControl.Schedules;

internal static class EquipmentScheduleScenarios
{
    public static void Run()
    {
        DateTimeOffset first = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));
        EquipmentSchedule once = new(Guid.NewGuid(), 1, first, false, []);
        EquipmentSchedule weekly = new(Guid.NewGuid(), 1, first, true, [new DateOnly(2026, 12, 14)]);
        Expect(once.GetNext(null) == first && once.GetNext(first) is null, "Single schedule only occurs once.");
        Expect(weekly.GetNext(first.ToUniversalTime()) == first.AddDays(7), "Weekly recurrence survives a UTC database checkpoint.");
        Expect(weekly.ShouldSkipHoliday(first.AddDays(7).ToUniversalTime()), "Holiday dates use the schedule's local offset.");
        Expect(!weekly.ShouldSkipHoliday(first.AddDays(14)), "After the holiday the weekly schedule is active again.");
        Expect(EquipmentSchedule.IsMissed(first, first.AddSeconds(1)), "Occurrences before service startup must be skipped.");
        Expect(!EquipmentSchedule.IsMissed(first, first), "An occurrence at startup is eligible.");
        Console.WriteLine("PASS: equipment-control / once, weekly, holiday and startup cutoff");
    }

    private static void Expect(bool condition, string message)
    {
        if (!condition)
        {
            throw new InvalidOperationException(message);
        }
    }
}
