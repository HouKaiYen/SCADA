using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

public sealed class EquipmentScheduleTests
{
    /// <summary>首次時間加上每週重複的單一時間列；時間依首次時間的時差。</summary>
    private static EquipmentSchedule FromFirstAt(Guid pointId, double value, DateTimeOffset firstAt, bool weekly,
        DateOnly[] holidays)
    {
        TimeZoneInfo zone = TimeZoneInfo.CreateCustomTimeZone("fixed", firstAt.Offset, null, null);
        DateOnly date = DateOnly.FromDateTime(firstAt.DateTime);
        return new(pointId, [new(TimeOnly.FromDateTime(firstAt.DateTime), false, value)],
            weekly ? [firstAt.DayOfWeek] : [], weekly ? null : date, holidays, zone, firstAt);
    }

    [Fact]
    public void OnceWeeklyHolidayAndStartupCutoff()
    {
        DateTimeOffset first = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));
        EquipmentSchedule once = FromFirstAt(Guid.NewGuid(), 1, first, false, []);
        EquipmentSchedule weekly = FromFirstAt(Guid.NewGuid(), 1, first, true, [new DateOnly(2026, 12, 14)]);
        Assert.True(once.GetNext(null, null)!.At == first && once.GetNext(first, null) is null, "Single schedule only occurs once.");
        Assert.True(weekly.GetNext(first.ToUniversalTime(), null)!.At == first.AddDays(7),
            "Weekly recurrence survives a UTC database checkpoint.");
        Assert.True(weekly.GetNext(first, null)!.Holiday, "Holiday dates use the schedule's local offset.");
        Assert.True(!weekly.GetNext(first.AddDays(7), null)!.Holiday, "After the holiday the weekly schedule is active again.");
        Assert.True(EquipmentSchedule.IsMissed(first, first.AddSeconds(1)),
            "Occurrences before service startup must be skipped.");
        Assert.True(!EquipmentSchedule.IsMissed(first, first), "An occurrence at startup is eligible.");
    }

    [Fact]
    public void UpcomingOccurrenceSkipsPastTimesAndHolidays()
    {
        DateTimeOffset first = new(2026, 12, 7, 8, 0, 0, TimeSpan.FromHours(8));
        EquipmentSchedule once = FromFirstAt(Guid.NewGuid(), 1, first, false, []);
        EquipmentSchedule weekly = FromFirstAt(Guid.NewGuid(), 1, first, true, [new DateOnly(2026, 12, 14)]);
        Assert.Equal(first, once.GetUpcoming(first)!.At);
        Assert.Null(once.GetUpcoming(first.AddSeconds(1)));
        Assert.Null(FromFirstAt(Guid.NewGuid(), 1, first, false, [new DateOnly(2026, 12, 7)]).GetUpcoming(first));
        Assert.Equal(first, weekly.GetUpcoming(first.AddDays(-30))!.At);
        Assert.Equal(first.AddDays(14), weekly.GetUpcoming(first.AddSeconds(1).ToUniversalTime())!.At);
    }
}
