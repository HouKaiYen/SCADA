using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>規則引用的對象：發布檢查用的有效性，以及依設備子系統的查看範圍。</summary>
internal sealed class InterlockTargetReader(ScadaDbContext database, IConfiguration configuration)
{
    public async Task<RuleTargets> ForAsync(RuleGraph graph, CancellationToken token)
    {
        Guid[] points = RuleSnapshot.Ids(PointIds(graph));
        Guid[] groups = RuleSnapshot.Ids(graph.Nodes.Select(node => node.Config).OfType<AlarmNode>().Select(node => node.Id));
        HashSet<Guid> existing = [.. await database.Set<Point>().AsNoTracking().Where(point => points.Contains(point.Id))
            .Select(point => point.Id).ToListAsync(token)];
        HashSet<Guid> writable = [.. await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => points.Contains(point.PointId) && point.Writable).Select(point => point.PointId).ToListAsync(token)];
        // 模擬點位的控制以設定啟用，與控制入口相同
        writable.UnionWith(points.Where(id => configuration.GetValue<bool>($"EquipmentControl:Points:{id}:Writable")));
        HashSet<Guid> arming = [.. await database.Set<PointAlarm>().AsNoTracking()
            .Where(alarm => points.Contains(alarm.PointId) && alarm.Enabled && alarm.ArmingSwitch)
            .Select(alarm => alarm.PointId).ToListAsync(token)];
        List<AlarmSource> sources = await database.Set<AlarmSource>().AsNoTracking()
            .Where(source => groups.Contains(source.RuleId) || groups.Contains(source.PointId)).ToListAsync(token);
        HashSet<Guid> states = [.. await database.Set<PointState>().AsNoTracking()
            .Where(state => points.Contains(state.PointId)).Select(state => state.PointId).ToListAsync(token)];
        states.UnionWith((await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(item => points.Contains(item.PointId)).ToListAsync(token))
            .Where(item => item.ReadRule().Mode is PointDecodingMode.RegisterBit or PointDecodingMode.DiscreteInputs
                or PointDecodingMode.CodeMap or PointDecodingMode.BitCombo)
            .Select(item => item.PointId));

        string[] referenced = [.. PointIds(graph)];
        Guid[] buttonIds = VirtualTargets.ButtonIds(referenced);
        Guid[] groupIds = VirtualTargets.GroupIds(referenced);
        HashSet<string> virtualTargets = [.. (await database.Set<VirtualButton>().AsNoTracking()
                .Where(button => buttonIds.Contains(button.Id)).Select(button => button.Id).ToListAsync(token))
            .Select(VirtualTargets.Button)];
        HashSet<string> buttons = [.. virtualTargets];
        virtualTargets.UnionWith((await database.Set<ControlGroup>().AsNoTracking()
                .Where(group => groupIds.Contains(group.Id)).Select(group => group.Id).ToListAsync(token))
            .Select(VirtualTargets.Group));

        Dictionary<Guid, ColorTempRange> ranges = await ControlTargetReader.ColorTempRangesAsync(database, points, token);
        return new RuleTargets(
            id => virtualTargets.Contains(id) || (Guid.TryParse(id, out Guid point) && existing.Contains(point)),
            (id, armingSwitch) => (!armingSwitch && virtualTargets.Contains(id))
                || (Guid.TryParse(id, out Guid point) && (armingSwitch ? arming : writable).Contains(point)),
            (source, id) => Guid.TryParse(id, out Guid key)
                && sources.Any(item => source == "group" ? item.RuleId == key : item.PointId == key),
            id => buttons.Contains(id) || (Guid.TryParse(id, out Guid point) && states.Contains(point)),
            (id, value) => Guid.TryParse(id, out Guid point) ? ranges.GetValueOrDefault(point)?.Problem(value) : null);
    }

    /// <summary>
    /// 可查看的規則：引用的設備點位、按鍵與群組成員都在可查看的子系統內；null 表示全部可看。不屬於任何設備的點位不設限。
    /// </summary>
    public async Task<HashSet<Guid>> VisibleAsync(IReadOnlyList<EquipmentInterlockRule> rules, string[]? visibleSubsystems,
        CancellationToken token)
    {
        if (visibleSubsystems is null)
        {
            return [.. rules.Select(rule => rule.Id)];
        }

        Dictionary<Guid, string[]> targets = rules.ToDictionary(rule => rule.Id,
            rule => PointIds(RuleDefinition.Read(rule.DefinitionJson ?? rule.DraftJson!)).ToArray());
        string[] all = [.. targets.Values.SelectMany(ids => ids)];
        Guid[] buttonIds = VirtualTargets.ButtonIds(all);
        Guid[] groupIds = VirtualTargets.GroupIds(all);
        Dictionary<Guid, string> buttons = await database.Set<VirtualButton>().AsNoTracking()
            .Where(button => buttonIds.Contains(button.Id)).ToDictionaryAsync(button => button.Id, button => button.SubsystemId, token);
        ILookup<Guid, Guid> members = (await database.Set<ControlGroupMember>().AsNoTracking()
                .Where(member => groupIds.Contains(member.GroupId) && member.PointId != null).ToListAsync(token))
            .ToLookup(member => member.GroupId, member => member.PointId!.Value);
        Dictionary<Guid, Guid[]> referenced = targets.ToDictionary(rule => rule.Key, rule => (Guid[])
        [
            .. RuleSnapshot.Ids(rule.Value),
            .. VirtualTargets.GroupIds(rule.Value).SelectMany(group => members[group])
        ]);
        Guid[] points = [.. referenced.Values.SelectMany(ids => ids).Distinct()];
        Dictionary<Guid, string> subsystems = await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where points.Contains(card.PointId)
            select new { card.PointId, equipment.SubsystemId }).ToDictionaryAsync(row => row.PointId, row => row.SubsystemId, token);
        return [.. referenced.Where(rule => rule.Value.All(id =>
                !subsystems.TryGetValue(id, out string? subsystem) || visibleSubsystems.Contains(subsystem))
            && VirtualTargets.ButtonIds(targets[rule.Key]).All(id =>
                !buttons.TryGetValue(id, out string? subsystem) || visibleSubsystems.Contains(subsystem)))
            .Select(rule => rule.Key)];
    }

    private static IEnumerable<string> PointIds(RuleGraph graph) => graph.Nodes.Select(node => node.Config switch
    {
        PointNode point => point.PointId,
        ActionNode action => action.PointId,
        AlarmNode { Source: "point" } alarm => alarm.Id,
        _ => null
    }).OfType<string>();
}
