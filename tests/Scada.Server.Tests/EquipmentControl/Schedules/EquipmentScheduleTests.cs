using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

public sealed class EquipmentScheduleTests
{
    [Fact]
    public void OnceWeeklyHolidayAndStartupCutoff()
    {
        DateTimeOffset first = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));
        EquipmentSchedule once = new(Guid.NewGuid(), 1, first, false, []);
        EquipmentSchedule weekly = new(Guid.NewGuid(), 1, first, true, [new DateOnly(2026, 12, 14)]);
        Assert.True(once.GetNext(null) == first && once.GetNext(first) is null, "Single schedule only occurs once.");
        Assert.True(weekly.GetNext(first.ToUniversalTime()) == first.AddDays(7),
            "Weekly recurrence survives a UTC database checkpoint.");
        Assert.True(weekly.ShouldSkipHoliday(first.AddDays(7).ToUniversalTime()),
            "Holiday dates use the schedule's local offset.");
        Assert.True(!weekly.ShouldSkipHoliday(first.AddDays(14)), "After the holiday the weekly schedule is active again.");
        Assert.True(EquipmentSchedule.IsMissed(first, first.AddSeconds(1)),
            "Occurrences before service startup must be skipped.");
        Assert.True(!EquipmentSchedule.IsMissed(first, first), "An occurrence at startup is eligible.");
    }
}
