using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>規格 operation-log「排程時間由幾點改成幾點」。</summary>
public sealed class ScheduleTimeChangeTests
{
    [Theory]
    [InlineData("08:00", "07:30", "08:00 → 07:30")]
    [InlineData("08:00,18:00", "07:30,18:00", "08:00 → 07:30")]
    [InlineData("08:00,18:00", "07:30,19:00", "08:00、18:00 → 07:30、19:00")]
    [InlineData("08:00", "08:00,+06:00", "新增 隔日 06:00")]
    [InlineData("08:00,18:00", "08:00", "移除 18:00")]
    [InlineData("18:00,08:00", "08:00,18:00", null)]
    public void DescribesOnlyTheTimesThatChanged(string before, string after, string? expected) =>
        Assert.Equal(expected, ScheduleDefinitions.DescribeTimeChange(Weekly(before), Weekly(after)));

    [Fact]
    public void TheFirstPublicationHasNothingToCompare() =>
        Assert.Null(ScheduleDefinitions.DescribeTimeChange(null, Weekly("08:00")));

    [Fact]
    public void AOneTimeScheduleIncludesItsDate() => Assert.Equal("2026-12-25 08:00 → 2026-12-26 08:00",
        ScheduleDefinitions.DescribeTimeChange(Weekly("08:00") with { Mode = "once", Date = new(2026, 12, 25) },
            Weekly("08:00") with { Mode = "once", Date = new(2026, 12, 26) }));

    private static ScheduleService.Definition Weekly(string times) => new([], Mode: "weekly", Entries:
        [.. times.Split(',').Select(time => new ScheduleService.Entry(time.TrimStart('+'), [], time.StartsWith('+')))]);
}
