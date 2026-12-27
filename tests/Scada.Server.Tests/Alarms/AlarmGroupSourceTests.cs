using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms;

namespace Scada.Server.Tests.Alarms;

/// <summary>OpenSpec add-equipment-point-mapping 決策 4：點位加入警報群組後，警報來源併入群組規則、不另產生單點警報。</summary>
public sealed class AlarmGroupSourceTests
{
    private static readonly Guid Group = Guid.NewGuid();
    private static readonly Guid Temperature = Guid.NewGuid();
    private static readonly Guid Mode = Guid.NewGuid();
    private static readonly Guid Plain = Guid.NewGuid();
    private static readonly Guid TemperatureRule = Guid.NewGuid();
    private static readonly Guid ModeFault = Guid.NewGuid();
    private static readonly Guid ModeWarning = Guid.NewGuid();

    private static readonly HashSet<Guid> Generated = [TemperatureRule, ModeFault, ModeWarning];

    private static readonly AlarmSource[] PointSources =
    [
        new(TemperatureRule, Temperature, 0, "above", 28.5),
        new(ModeFault, Mode, 2),
        new(ModeWarning, Mode, 1),
    ];

    [Fact]
    public void PointsOutsideGroupsKeepTheirOwnRules()
    {
        IReadOnlyList<AlarmSource> effective = AlarmEvaluation.EffectiveSources(PointSources, Generated);
        Assert.Equal(PointSources, effective);
    }

    [Fact]
    public void GroupMembersUseTheirOwnConditionsUnderTheGroupRule()
    {
        AlarmSource[] sources = [.. PointSources, new(Group, Temperature, 1), new(Group, Mode, 1)];

        IReadOnlyList<AlarmSource> effective = AlarmEvaluation.EffectiveSources(sources, Generated);

        Assert.All(effective, source => Assert.Equal(Group, source.RuleId));
        Assert.Equal(
            [(Temperature, "above", 28.5, 0d), (Mode, "equals", (double?)null, 2d), (Mode, "equals", null, 1d)],
            effective.Select(source => (source.PointId, source.Condition, source.Threshold, source.ActiveValue)));
    }

    [Fact]
    public void GroupSourcesWithoutPointAlarmsKeepTheirValue()
    {
        AlarmSource plain = new(Group, Plain, 1);
        AlarmSource[] sources = [.. PointSources, plain, new(Group, Temperature, 1)];

        IReadOnlyList<AlarmSource> effective = AlarmEvaluation.EffectiveSources(sources, Generated);

        Assert.Contains(plain, effective);
        Assert.DoesNotContain(effective, source => source.RuleId == TemperatureRule);
        Assert.Contains(effective, source => source is { RuleId: var rule, PointId: var point, Condition: "above" }
            && rule == Group && point == Temperature);
        Assert.Contains(effective, source => source.RuleId == ModeFault);
    }
}
