using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>規則引用的對象：發布檢查用的有效性，以及依設備子系統的查看範圍。</summary>
internal sealed class InterlockTargets(ScadaDbContext database, IConfiguration configuration)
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

        return new RuleTargets(
            id => Guid.TryParse(id, out Guid point) && existing.Contains(point),
            (id, armingSwitch) => Guid.TryParse(id, out Guid point) && (armingSwitch ? arming : writable).Contains(point),
            (source, id) => Guid.TryParse(id, out Guid key)
                && sources.Any(item => source == "group" ? item.RuleId == key : item.PointId == key),
            id => Guid.TryParse(id, out Guid point) && states.Contains(point));
    }

    /// <summary>
    /// 可查看的規則：引用的設備點位都在可查看的子系統內；null 表示全部可看。不屬於任何設備的點位不設限。
    /// </summary>
    public async Task<HashSet<Guid>> VisibleAsync(IReadOnlyList<EquipmentInterlockRule> rules, string[]? visibleSubsystems,
        CancellationToken token)
    {
        if (visibleSubsystems is null)
        {
            return [.. rules.Select(rule => rule.Id)];
        }

        Dictionary<Guid, Guid[]> referenced = rules.ToDictionary(rule => rule.Id,
            rule => RuleSnapshot.Ids(PointIds(RuleDefinition.Read(rule.DefinitionJson ?? rule.DraftJson!))));
        Guid[] points = [.. referenced.Values.SelectMany(ids => ids).Distinct()];
        Dictionary<Guid, string> subsystems = await (
            from card in database.Set<EquipmentPoint>().AsNoTracking()
            join equipment in database.Set<EquipmentItem>().AsNoTracking() on card.EquipmentId equals equipment.Id
            where points.Contains(card.PointId)
            select new { card.PointId, equipment.SubsystemId }).ToDictionaryAsync(row => row.PointId, row => row.SubsystemId, token);
        return [.. referenced.Where(rule => rule.Value.All(id =>
            !subsystems.TryGetValue(id, out string? subsystem) || visibleSubsystems.Contains(subsystem))).Select(rule => rule.Key)];
    }

    private static IEnumerable<string> PointIds(RuleGraph graph) => graph.Nodes.Select(node => node.Config switch
    {
        PointNode point => point.PointId,
        ActionNode action => action.PointId,
        AlarmNode { Source: "point" } alarm => alarm.Id,
        _ => null
    }).OfType<string>();
}
