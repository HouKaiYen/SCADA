using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>
/// 一次讀出所有規則引用的輸入。點位停用、沒有取樣或品質不良（含通訊連線、模組被停用）為未知。
/// </summary>
internal sealed class RuleSnapshot
{
    private readonly Dictionary<Guid, string> names;
    private readonly Dictionary<Guid, double> values;
    private readonly List<AlarmSource> sources;
    private readonly HashSet<Guid> groups;
    private readonly List<AlarmEvent> active;

    private readonly Dictionary<Guid, double> buttons;
    private readonly HashSet<Guid> controlGroups;

    private RuleSnapshot(Dictionary<Guid, string> names, Dictionary<Guid, double> values, List<AlarmSource> sources,
        List<AlarmEvent> active, Dictionary<Guid, double> buttons, HashSet<Guid> controlGroups)
    {
        this.buttons = buttons;
        this.controlGroups = controlGroups;
        this.names = names;
        this.values = values;
        this.sources = sources;
        groups = [.. sources.Select(source => source.RuleId)];
        this.active = active;
    }

    public static async Task<RuleSnapshot> ReadAsync(ScadaDbContext database, IReadOnlyList<RuleGraph> graphs,
        CancellationToken token)
    {
        RuleNodeConfig[] configs = [.. graphs.SelectMany(graph => graph.Nodes).Select(node => node.Config)];
        Guid[] alarmPoints = Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "point").Select(node => node.Id));
        Guid[] alarmGroups = Ids(configs.OfType<AlarmNode>().Where(node => node.Source == "group").Select(node => node.Id));
        List<AlarmSource> sources = await database.Set<AlarmSource>().AsNoTracking()
            .Where(source => alarmGroups.Contains(source.RuleId) || alarmPoints.Contains(source.PointId)).ToListAsync(token);
        Guid[] pointIds =
        [
            .. Ids(configs.OfType<PointNode>().Select(node => node.PointId)
                .Concat(configs.OfType<ActionNode>().Select(node => node.PointId))),
            .. alarmPoints,
            .. sources.Select(source => source.PointId)
        ];
        DbSet<PointSample> samples = database.Set<PointSample>();
        var points = await database.Set<Point>().AsNoTracking().Where(point => pointIds.Contains(point.Id))
            .Select(point => new
            {
                point.Id,
                point.Name,
                Latest = point.Enabled
                    ? samples.Where(sample => sample.PointId == point.Id).OrderByDescending(sample => sample.SampledAt)
                        .FirstOrDefault()
                    : null
            }).ToListAsync(token);
        Guid[] alarmRules = [.. sources.Select(source => source.RuleId).Distinct()];
        List<AlarmEvent> active = await database.Set<AlarmEvent>().AsNoTracking()
            .Where(item => item.RecoveredAt == null && item.RuleId != null && alarmRules.Contains(item.RuleId.Value)).ToListAsync(token);
        string[] targets = [.. configs.OfType<PointNode>().Select(node => node.PointId)
            .Concat(configs.OfType<ActionNode>().Select(node => node.PointId))];
        Guid[] buttonIds = VirtualTargets.ButtonIds(targets);
        Guid[] groupIds = VirtualTargets.GroupIds(targets);
        HashSet<Guid> on = [.. await database.Set<VirtualButtonState>().AsNoTracking()
            .Where(state => buttonIds.Contains(state.ButtonId) && state.On).Select(state => state.ButtonId).ToListAsync(token)];
        // 按鈕平時是放開的 0，按下的瞬間由按下流程代入 1
        Dictionary<Guid, double> buttons = (await database.Set<VirtualButton>().AsNoTracking()
                .Where(button => buttonIds.Contains(button.Id)).Select(button => new { button.Id, button.Kind }).ToListAsync(token))
            .ToDictionary(button => button.Id,
                button => button.Kind == VirtualButtonKinds.Switch && on.Contains(button.Id) ? 1d : 0d);
        HashSet<Guid> groups = [.. await database.Set<ControlGroup>().AsNoTracking().Where(group => groupIds.Contains(group.Id))
            .Select(group => group.Id).ToListAsync(token)];
        return new RuleSnapshot(points.ToDictionary(point => point.Id, point => point.Name),
            points.Where(point => point.Latest is { Quality: "good", Value: not null })
                .ToDictionary(point => point.Id, point => point.Latest!.Value!.Value),
            sources, active, buttons, groups);
    }

    public double? Point(string id) => VirtualTargets.TryButton(id, out Guid button)
        ? buttons.TryGetValue(button, out double state) ? state : null
        : Guid.TryParse(id, out Guid point) && values.TryGetValue(point, out double value) ? value : null;

    /// <summary>有發生中的警報為成立；否則任一來源點位讀不到時為未知。</summary>
    public bool? Alarm(string source, string id)
    {
        if (!Guid.TryParse(id, out Guid key))
        {
            return null;
        }

        bool group = source == "group";
        if (active.Any(item => group ? item.RuleId == key : item.TriggeredPointIds.Contains(key)))
        {
            return true;
        }

        Guid[] points = [.. sources.Where(item => group ? item.RuleId == key : item.PointId == key).Select(item => item.PointId)];
        return points.Length > 0 && points.All(values.ContainsKey) ? false : null;
    }

    /// <summary>引用的點位與警報都還存在。</summary>
    public bool Refers(RuleGraph graph) => graph.Nodes.All(node => node.Config switch
    {
        PointNode point => Known(point.PointId),
        ActionNode action when VirtualTargets.TryGroup(action.PointId, out Guid group) => controlGroups.Contains(group),
        ActionNode action => Known(action.PointId),
        AlarmNode { Source: "group" } alarm => Guid.TryParse(alarm.Id, out Guid id) && groups.Contains(id),
        AlarmNode alarm => Guid.TryParse(alarm.Id, out Guid id) && sources.Any(source => source.PointId == id),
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
        ? buttons.ContainsKey(button)
        : Guid.TryParse(id, out Guid point) && names.ContainsKey(point);

    private string Name(string id) => Guid.TryParse(id, out Guid point) ? names.GetValueOrDefault(point, id) : id;
}
