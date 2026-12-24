using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

public sealed class ScheduleDefinitionTests
{
    private static readonly TimeZoneInfo Taipei = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");
    private static readonly Guid Light = Guid.NewGuid(), Infrared = Guid.NewGuid();

    private static ScheduleService.Definition Read(string json) =>
        JsonSerializer.Deserialize<ScheduleService.Definition>(json, ScheduleService.Json)!;

    private static ScheduleService.Definition Weekly() => new(
        [new(Light, Kind: "control"), new(Infrared, Kind: "arming")], Holidays: [], Name: "保全區上下班", Mode: "weekly",
        Days: [DayOfWeek.Monday, DayOfWeek.Friday], Entries:
        [
            new("08:00", [new(0, "set", 1), new(1, "disarm")]),
            new("05:00", [new(0, "set", 0)], NextDay: true),
        ]);

    [Fact]
    public void Version2JsonKeepsRowsNextDayAndNumericDays()
    {
        ScheduleService.Definition read = Read($$"""
            {"name":"燈","mode":"weekly","days":[1,5],"holidays":["2026-12-25"],
             "targets":[{"kind":"control","pointId":"{{Light}}"}],
             "entries":[{"time":"18:00","actions":[{"target":0,"op":"set","value":1}]},
                        {"time":"05:00","nextDay":true,"actions":[{"target":0,"op":"set","value":0}]}]}
            """);

        Assert.Null(ScheduleDefinitionRules.Validate(read));
        Assert.Equal([DayOfWeek.Monday, DayOfWeek.Friday], read.Days);
        Assert.True(read.Entries![1].NextDay);
        string json = JsonSerializer.Serialize(read, ScheduleService.Json);
        Assert.Contains("\"days\":[1,5]", json);
        Assert.DoesNotContain("firstAt", json);
        Assert.DoesNotContain("\"action\"", json);
    }

    [Fact]
    public void Version1BecomesAnEquivalentWeeklyScheduleInTheSiteTimeZone()
    {
        // 2026-12-21（週一）UTC 22:30 在案場是週二 06:30，假日日期要跟著平移
        ScheduleService.Definition upgraded = ScheduleDefinitionRules.Upgrade(Read($$"""
            {"firstAt":"2026-12-21T22:30:00+00:00","weekly":true,"holidays":["2026-12-28"],
             "targets":[{"pointId":"{{Light}}","action":"start"},{"pointId":"{{Infrared}}","action":"arm"}]}
            """), Taipei, (point, action) => point == Light && action == "start" ? 1 : null);

        Assert.Equal("weekly", upgraded.Mode);
        Assert.Equal([DayOfWeek.Tuesday], upgraded.Days);
        Assert.Equal([new DateOnly(2026, 12, 29)], upgraded.Holidays!);
        Assert.Equal([new(Light, Kind: "control"), new(Infrared, Kind: "arming")], upgraded.Targets);
        ScheduleService.Entry entry = Assert.Single(upgraded.Entries!);
        Assert.Equal("06:30", entry.Time);
        Assert.False(entry.NextDay);
        Assert.Equal([new(0, "set", 1), new(1, "arm")], entry.Actions);
        // 首次時間仍是起點，升級不讓未開始的排程提早執行
        Assert.Equal(new DateTimeOffset(2026, 12, 21, 22, 30, 0, TimeSpan.Zero), upgraded.FirstAt);
    }

    [Fact]
    public void Version1SingleRunKeepsItsDateAndSeconds()
    {
        ScheduleService.Definition upgraded = ScheduleDefinitionRules.Upgrade(Read($$"""
            {"firstAt":"2026-12-07T08:00:12.5+08:00","weekly":false,"holidays":[],
             "targets":[{"pointId":"{{Light}}","action":"start"}]}
            """), Taipei, (_, _) => null);

        Assert.Equal("once", upgraded.Mode);
        Assert.Equal(new DateOnly(2026, 12, 7), upgraded.Date);
        Assert.Null(upgraded.Days);
        Assert.Equal("08:00:12.5", Assert.Single(upgraded.Entries!).Time);
        // 找不到控制設定的動作保留為沒有值，執行時視為對象無效
        Assert.Null(upgraded.Entries![0].Actions[0].Value);
    }

    [Fact]
    public void Version2IsNotConvertedAgain()
    {
        ScheduleService.Definition weekly = Weekly();

        Assert.Same(weekly, ScheduleDefinitionRules.Upgrade(weekly, Taipei, (_, _) => null));
    }

    [Fact]
    public void SameTimeOnTheSameDayOrTheNextDayIsDuplicate()
    {
        ScheduleService.Definition weekly = Weekly();
        ScheduleService.Entry morning = weekly.Entries![0];

        Assert.Null(ScheduleDefinitionRules.Validate(weekly with { Entries = [morning, morning with { NextDay = true }] }));
        Assert.Equal("時間列重複：08:00", ScheduleDefinitionRules.Validate(weekly with { Entries = [morning, morning] }));
        Assert.Equal("時間列重複：隔天 08:00", ScheduleDefinitionRules.Validate(
            weekly with { Entries = [morning with { NextDay = true }, morning with { NextDay = true }] }));
    }

    private static readonly (string Expected, Func<ScheduleService.Definition, ScheduleService.Definition> Change)[] Invalid =
    [
        ("名稱", item => item with { Name = " " }),
        ("模式", item => item with { Mode = "daily" }),
        ("星期", item => item with { Days = [] }),
        ("星期", item => item with { Days = [DayOfWeek.Monday, DayOfWeek.Monday] }),
        ("星期", item => item with { Days = [(DayOfWeek)7] }),
        ("日期", item => item with { Mode = "once", Days = null }),
        ("假日", item => item with { Holidays = null }),
        ("控制對象", item => item with { Targets = [] }),
        ("控制對象", item => item with { Targets = [new(Light, Kind: "control"), new(Light, Kind: "control")] }),
        ("控制對象", item => item with { Targets = [new(Light, Kind: "camera")] }),
        ("時間列", item => item with { Entries = [] }),
        ("時間格式", item => item with { Entries = [new("8:00", [new(0, "set", 1)])] }),
        ("時間格式", item => item with { Entries = [new("08:00:00", [new(0, "set", 1)])] }),
        ("時間格式", item => item with { Entries = [new("24:00", [new(0, "set", 1)])] }),
        ("沒有任何動作", item => item with { Entries = [new("08:00", [])] }),
        ("對象", item => item with { Entries = [new("08:00", [new(2, "set", 1)])] }),
        ("對象", item => item with { Entries = [new("08:00", [new(0, "set", 1), new(0, "set", 0)])] }),
        // 動作須與對象種類相符
        ("種類", item => item with { Entries = [new("08:00", [new(0, "arm")])] }),
        ("種類", item => item with { Entries = [new("08:00", [new(1, "set", 1)])] }),
        ("寫入值", item => item with { Entries = [new("08:00", [new(0, "set")])] }),
        ("寫入值", item => item with { Entries = [new("08:00", [new(0, "set", double.NaN)])] }),
        ("寫入值", item => item with { Entries = [new("08:00", [new(0, "pulse", 1)])] }),
        ("舊格式", item => item with { Weekly = true }),
        ("舊格式", item => item with { Targets = [new(Light, "start", "control")] }),
    ];

    [Fact]
    public void InvalidVersion2IsRejected() => Assert.All(Invalid, item =>
        Assert.Contains(item.Expected, ScheduleDefinitionRules.Validate(item.Change(Weekly()))));

    [Fact]
    public void SiteTimeZoneDefaultsToTaipeiAndRejectsUnknownIds()
    {
        static IConfiguration Settings(string? zone) => new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Site:TimeZone"] = zone }).Build();

        Assert.Equal(TimeSpan.FromHours(8), ScheduleDefinitionRules.SiteTimeZone(Settings(null)).BaseUtcOffset);
        Assert.Equal(TimeSpan.FromHours(9), ScheduleDefinitionRules.SiteTimeZone(Settings("Asia/Tokyo")).BaseUtcOffset);
        Assert.Throws<InvalidOperationException>(() => ScheduleDefinitionRules.SiteTimeZone(Settings("Mars/Olympus")));
    }
}
