using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>OpenSpec add-schedule-targets-and-control-history / 排程時間表。</summary>
public sealed class EquipmentScheduleScenarios
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");
    private static readonly Guid Point = Guid.NewGuid();
    private static readonly DayOfWeek[] Workdays =
        [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday];

    // 2026-12-21 為週一
    private static DateTimeOffset At(int day, int hour, int minute = 0) => new(2026, 12, day, hour, minute, 0, TimeSpan.FromHours(8));

    private static ScheduleService.Entry Row(string time, double value, bool nextDay = false) =>
        new(time, [new(0, "set", value)], nextDay);

    private static EquipmentSchedule Weekly(ScheduleService.Entry[] entries, params int[] holidays) => EquipmentSchedule.For(
        new([new(Point, Kind: "control")], [.. holidays.Select(day => new DateOnly(2026, 12, day))],
            Name: "排程", Mode: "weekly", Days: Workdays, Entries: entries), 0, Taipei);

    private static (DateTimeOffset, double, bool)[] Between(EquipmentSchedule schedule, DateTimeOffset from, DateTimeOffset to) =>
        [.. schedule.From(from).TakeWhile(item => item.At < to).Select(item => (item.At, item.Value, item.Holiday))];

    [Fact]
    public void WorkdaySchedulesRunBothTimesAndSkipTheWeekend()
    {
        EquipmentSchedule schedule = Weekly([Row("18:00", 1), Row("08:00", 0)]);

        Assert.Equal(
            [(At(25, 8), 0, false), (At(25, 18), 1, false), (At(28, 8), 0, false)],
            Between(schedule, At(25, 0).ToUniversalTime(), At(28, 9)));
    }

    [Fact]
    public void NextDayRowRunsAfterTheOwningDayOnly()
    {
        EquipmentSchedule schedule = Weekly([Row("18:00", 1), Row("05:00", 0, nextDay: true)]);

        // 週五 18:00、週六 05:00；週一 05:00 不送（週日未勾選）
        Assert.Equal(
            [(At(25, 18), 1, false), (At(26, 5), 0, false), (At(28, 18), 1, false), (At(29, 5), 0, false)],
            Between(schedule, At(25, 9), At(29, 6)));
    }

    [Fact]
    public void HolidayFollowsTheOwningDayIncludingItsNextDayRow()
    {
        EquipmentSchedule schedule = Weekly([Row("18:00", 1), Row("05:00", 0, nextDay: true)], 25);

        Assert.Equal(
            [(At(25, 5), 0, false), (At(25, 18), 1, true), (At(26, 5), 0, true), (At(28, 18), 1, false)],
            Between(schedule, At(25, 0), At(28, 19)));
        Assert.Equal(At(28, 18), schedule.GetUpcoming(At(25, 9))!.At);
    }

    [Fact]
    public void MissedTimesAreNotReplayedAfterTheSchedulePointInTime()
    {
        EquipmentSchedule schedule = Weekly([Row("08:00", 0), Row("18:00", 1)]);

        // 重新啟用後只看啟用之後的時間點；已執行過的時間點不重複
        Assert.Equal(At(24, 18), schedule.GetNext(At(21, 8), At(24, 9))!.At);
        Assert.Equal(At(25, 8), schedule.GetNext(At(24, 18).ToUniversalTime(), At(21, 0))!.At);
        Assert.True(EquipmentSchedule.IsMissed(At(24, 18), At(24, 19)));
    }

    [Fact]
    public void SingleDateRunsEveryRowOnce()
    {
        EquipmentSchedule schedule = EquipmentSchedule.For(
            new([new(Point, Kind: "arming")], [], Name: "單次", Mode: "once", Date: new DateOnly(2026, 12, 25),
                Entries: [new("22:00", [new(0, "arm")]), new("06:00", [new(0, "disarm")], NextDay: true)]), 0, Taipei);

        Assert.Equal(EquipmentControlKind.Arming, schedule.Kind);
        Assert.Equal([(At(25, 22), 1, false), (At(26, 6), 0, false)], Between(schedule, At(1, 0), At(31, 0)));
        Assert.Null(schedule.GetNext(At(26, 6), null));
    }

    [Fact]
    public void Version1SchedulesKeepRunningAsBefore()
    {
        DateTimeOffset first = At(21, 18);
        ScheduleService.Definition legacy = ScheduleDefinitionRules.Upgrade(
            new([new(Point, "start")], [new DateOnly(2026, 12, 28)], FirstAt: first, Weekly: true), Taipei, (_, _) => 1);
        EquipmentSchedule schedule = EquipmentSchedule.For(legacy, 0, Taipei);

        // 首次時間之前不執行；之後每週一 18:00，假日那次略過
        Assert.Equal(
            [(At(21, 18), 1, false), (At(28, 18), 1, true)],
            Between(schedule, At(1, 0), At(31, 0)));
        Assert.Equal(At(21, 18), schedule.GetNext(null, At(1, 0))!.At);
    }

    [Fact]
    public void CoincidingSameDayAndNextDayRowsRunOnce()
    {
        // 週一的隔天 05:00 與週二的 05:00 是同一時刻：取當天列；當天那天是假日時取仍有效的前一天
        EquipmentSchedule both = Weekly([Row("05:00", 1), Row("05:00", 0, nextDay: true)]);
        Assert.Equal([(At(22, 5), 1, false)], Between(both, At(22, 0), At(22, 6)));
        EquipmentSchedule holiday = Weekly([Row("05:00", 1), Row("05:00", 0, nextDay: true)], 22);
        Assert.Equal([(At(22, 5), 0, false)], Between(holiday, At(22, 0), At(22, 6)));
    }

    [Fact]
    public void TargetWithoutAnyActionHasNoOccurrence()
    {
        EquipmentSchedule schedule = EquipmentSchedule.For(
            new([new(Point, Kind: "control"), new(Guid.NewGuid(), Kind: "control")], [], Name: "排程", Mode: "weekly",
                Days: Workdays, Entries: [Row("08:00", 1)]), 1, Taipei);

        Assert.Null(schedule.GetUpcoming(At(21, 0)));
    }

    [Fact]
    public void InvalidActionsKeepTheirTimeButAreNotUpcoming()
    {
        ScheduleService.Definition definition = new([new(Point, Kind: "control")], [], Name: "排程", Mode: "weekly",
            Days: Workdays, Entries: [Row("08:00", 7), Row("18:00", 1)]);
        EquipmentSchedule schedule = EquipmentSchedule.For(definition, 0, Taipei, (_, value) => value == 1);

        // 無效的時間點仍存在（寫入略過紀錄），下次排程只列有效者
        Assert.Equal([false, true], schedule.From(At(25, 0)).Take(2).Select(item => item.Valid));
        Assert.Equal(At(25, 18), schedule.GetUpcoming(At(25, 7))!.At);
        Assert.False(schedule.IsValid);
        Assert.True(EquipmentSchedule.For(definition, 0, Taipei).IsValid);
    }

    [Fact]
    public void ControlValuesMustFitTheDecodingRule()
    {
        Guid source = Guid.NewGuid();
        PointDecodingRule level = new(PointDecodingMode.Direct, [source]);
        PointDecodingRule codes = new(PointDecodingMode.CodeMap, [source], Codes: new() { [0] = 0, [255] = 255 });

        Assert.True(ControlEncoder.Accepts(level, 1) && !ControlEncoder.Accepts(level, 2));
        Assert.True(ControlEncoder.Accepts(codes, 255) && !ControlEncoder.Accepts(codes, 7));
        Assert.True(ControlEncoder.Accepts(new(PointDecodingMode.Registers, [source], Format: RegisterFormat.Float32), 19.5));
    }
}
