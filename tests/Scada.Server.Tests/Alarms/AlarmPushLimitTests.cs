using Scada.Server.Modules.Alarms.LiveAlarms;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Tests.Alarms;

public sealed class AlarmPushLimitTests
{
    private static readonly DateTime Start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static AlarmPush Push(string subsystem, string? level, int second, string change = "raised") =>
        new(Guid.NewGuid(), change, level, $"{subsystem}-{level}-{second}", subsystem, null, null, null,
            Start.AddSeconds(second), null, null, null, null);

    [Fact]
    public void ManyAlarmsInOneSubsystemOnlyCarryTheMostUrgentTwenty()
    {
        AlarmPush[] cooling = [.. Enumerable.Range(0, 497).Select(second => Push("hvac", second % 2 == 0 ? "提示" : null, second)),
            .. Enumerable.Range(497, 3).Select(second => Push("hvac", "重大", second))];
        AlarmPush[] fire = [.. Enumerable.Range(0, 20).Select(second => Push("fire", "提示", second))];

        IReadOnlyList<AlarmPush> pushed = AlarmAudience.MostUrgent([.. cooling, .. fire]);

        AlarmPush[] hvac = [.. pushed.Where(item => item.SubsystemId == "hvac")];
        Assert.Equal(20, hvac.Length);
        Assert.Equal(["重大", "重大", "重大"], hvac.Take(3).Select(item => item.Level));
        // 沒有分級的比照一般，排在提示之前
        Assert.All(hvac.Skip(3), item => Assert.Null(item.Level));
        Assert.Equal(fire, pushed.Where(item => item.SubsystemId == "fire"));
    }

    [Fact]
    public void RecoveriesDoNotTakeThePlaceOfNewAlarms()
    {
        AlarmPush[] recovered = [.. Enumerable.Range(0, 30).Select(second => Push("hvac", "重大", second, "recovered"))];
        AlarmPush raised = Push("hvac", "提示", 40);

        Assert.Contains(raised, AlarmAudience.MostUrgent([.. recovered, raised]));
    }
}
