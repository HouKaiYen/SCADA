using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <summary>規則引用的點位、警報來源、虛擬按鍵與群組；設定沒有變更時共用，不重新查詢。</summary>
internal sealed class RuleReferences
{
    /// <summary>引用的點位名稱；不在其中的點位已不存在。</summary>
    public required IReadOnlyDictionary<Guid, string> Names { get; init; }

    /// <summary>啟用中的點位；停用的點位視為讀不到。</summary>
    public required Guid[] PointIds { get; init; }

    /// <summary>各警報規則的來源點位。</summary>
    public required ILookup<Guid, Guid> PointsByAlarmRule { get; init; }

    /// <summary>有警報來源的點位。</summary>
    public required IReadOnlySet<Guid> AlarmPoints { get; init; }

    public required IReadOnlyDictionary<Guid, double> Buttons { get; init; }
    public required IReadOnlySet<Guid> ControlGroups { get; init; }

    public static async Task<RuleReferences> LoadAsync(ScadaDbContext database, IReadOnlyList<RuleGraph> graphs,
        CancellationToken token)
    {
        RuleNodeConfig[] configs = [.. graphs.SelectMany(graph => graph.Nodes).Select(node => node.Config)];
        Guid[] alarmPoints = RuleSnapshot.Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "point").Select(node => node.Id));
        Guid[] alarmGroups = RuleSnapshot.Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "group").Select(node => node.Id));
        List<AlarmSource> sources = await database.Set<AlarmSource>().AsNoTracking()
            .Where(source => alarmGroups.Contains(source.RuleId) || alarmPoints.Contains(source.PointId)).ToListAsync(token);
        string[] targets = [.. configs.OfType<PointNode>().Select(node => node.PointId)
            .Concat(configs.OfType<ActionNode>().Select(node => node.PointId))];
        Guid[] pointIds = [.. RuleSnapshot.Ids(targets), .. alarmPoints, .. sources.Select(source => source.PointId)];
        var points = await database.Set<Point>().AsNoTracking().Where(point => pointIds.Contains(point.Id))
            .Select(point => new { point.Id, point.Name, point.Enabled }).ToListAsync(token);
        Guid[] buttonIds = VirtualTargets.ButtonIds(targets);
        Guid[] groupIds = VirtualTargets.GroupIds(targets);
        HashSet<Guid> on = [.. await database.Set<VirtualButtonState>().AsNoTracking()
            .Where(state => buttonIds.Contains(state.ButtonId) && state.On).Select(state => state.ButtonId).ToListAsync(token)];
        return new RuleReferences
        {
            Names = points.ToDictionary(point => point.Id, point => point.Name),
            PointIds = [.. points.Where(point => point.Enabled).Select(point => point.Id)],
            PointsByAlarmRule = sources.ToLookup(source => source.RuleId, source => source.PointId),
            AlarmPoints = sources.Select(source => source.PointId).ToHashSet(),
            // 按鈕平時是放開的 0，按下的瞬間由按下流程代入 1
            Buttons = (await database.Set<VirtualButton>().AsNoTracking()
                    .Where(button => buttonIds.Contains(button.Id)).Select(button => new { button.Id, button.Kind }).ToListAsync(token))
                .ToDictionary(button => button.Id,
                    button => button.Kind == VirtualButtonKinds.Switch && on.Contains(button.Id) ? 1d : 0d),
            ControlGroups = (await database.Set<ControlGroup>().AsNoTracking().Where(group => groupIds.Contains(group.Id))
                .Select(group => group.Id).ToListAsync(token)).ToHashSet()
        };
    }
}

/// <summary>規則引用的警報中，正在發生的規則與觸發的點位。</summary>
internal sealed record ActiveAlarms(IReadOnlySet<Guid> Rules, IReadOnlySet<Guid> Points)
{
    public static async Task<ActiveAlarms> LoadAsync(ScadaDbContext database, RuleReferences references, CancellationToken token)
    {
        Guid[] rules = [.. references.PointsByAlarmRule.Select(rule => rule.Key)];
        if (rules.Length == 0)
        {
            return new(new HashSet<Guid>(), new HashSet<Guid>());
        }

        var active = await database.Set<AlarmEvent>().AsNoTracking()
            .Where(item => item.RecoveredAt == null && item.RuleId != null && rules.Contains(item.RuleId.Value))
            .Select(item => new { item.RuleId, item.TriggeredPointIds }).ToListAsync(token);
        return new(active.Select(item => item.RuleId!.Value).ToHashSet(),
            active.SelectMany(item => item.TriggeredPointIds).ToHashSet());
    }
}

/// <summary>
/// 某一刻全部規則引用的輸入。點位停用、沒有讀值或品質不良（含通訊連線、模組被停用）為未知。
/// </summary>
internal sealed class RuleSnapshot(RuleReferences references, ActiveAlarms alarms, IReadOnlyDictionary<Guid, double> values)
{
    public static async Task<RuleSnapshot> ReadAsync(ScadaDbContext database, CurrentReadings readings,
        IReadOnlyList<RuleGraph> graphs, CancellationToken token)
    {
        RuleReferences references = await RuleReferences.LoadAsync(database, graphs, token);
        return new(references, await ActiveAlarms.LoadAsync(database, references, token), ValuesOf(references, readings));
    }

    /// <summary>引用的點位目前可用的數值；讀不到的不在其中。</summary>
    public static IReadOnlyDictionary<Guid, double> ValuesOf(RuleReferences references, CurrentReadings readings) =>
        readings.Of(references.PointIds).Values.Where(sample => sample is { Quality: "good", Value: not null })
            .ToDictionary(sample => sample.PointId, sample => sample.Value!.Value);

    public double? Point(string id) => VirtualTargets.TryButton(id, out Guid button)
        ? references.Buttons.TryGetValue(button, out double state) ? state : null
        : Guid.TryParse(id, out Guid point) && values.TryGetValue(point, out double value) ? value : null;

    /// <summary>有發生中的警報為成立；否則任一來源點位讀不到時為未知。</summary>
    public bool? Alarm(string source, string id)
    {
        if (!Guid.TryParse(id, out Guid key))
        {
            return null;
        }

        bool group = source == "group";
        if ((group ? alarms.Rules : alarms.Points).Contains(key))
        {
            return true;
        }

        Guid[] points = group ? [.. references.PointsByAlarmRule[key]] : references.AlarmPoints.Contains(key) ? [key] : [];
        return points.Length > 0 && points.All(values.ContainsKey) ? false : null;
    }

    /// <summary>引用的點位與警報都還存在。</summary>
    public bool Refers(RuleGraph graph) => graph.Nodes.All(node => node.Config switch
    {
        PointNode point => Known(point.PointId),
        ActionNode action when VirtualTargets.TryGroup(action.PointId, out Guid group) => references.ControlGroups.Contains(group),
        ActionNode action => Known(action.PointId),
        AlarmNode { Source: "group" } alarm => Guid.TryParse(alarm.Id, out Guid id) && references.PointsByAlarmRule.Contains(id),
        AlarmNode alarm => Guid.TryParse(alarm.Id, out Guid id) && references.AlarmPoints.Contains(id),
        _ => true
    });

    /// <summary>結果未知的點位與警報輸入名稱。</summary>
    public string[] Unavailable(RuleGraph graph, IReadOnlyDictionary<string, NodeResult> results) =>
    [
        .. graph.Nodes.Where(node => results[node.Id] is { Number: null, Truth: null })
            .Select(node => node.Config switch
            {
                PointNode point => Name(point.PointId),
                AlarmNode { Source: "group" } => "警報群組",
                AlarmNode alarm => Name(alarm.Id),
                _ => null
            }).OfType<string>().Distinct()
    ];

    public static Guid[] Ids(IEnumerable<string> values) =>
        [.. values.Select(value => Guid.TryParse(value, out Guid id) ? id : Guid.Empty).Where(id => id != Guid.Empty).Distinct()];

    private bool Known(string id) => VirtualTargets.TryButton(id, out Guid button)
        ? references.Buttons.ContainsKey(button)
        : Guid.TryParse(id, out Guid point) && references.Names.ContainsKey(point);

    private string Name(string id) => Guid.TryParse(id, out Guid point) ? references.Names.GetValueOrDefault(point, id) : id;
}
