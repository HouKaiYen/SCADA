using Scada.Server.Modules.Points;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <summary>發布時檢查規則引用的對象。</summary>
internal sealed record RuleTargets(Func<string, bool> PointExists, Func<string, bool, bool> TargetValid,
    Func<string, string, bool> AlarmExists, Func<string, bool> HasStates,
    Func<string, double, string?> ValueProblem)
{
    /// <summary>不檢查對象（只看圖本身的結構）。</summary>
    public static RuleTargets Any { get; } = new(_ => true, (_, _) => true, (_, _) => true, _ => false, (_, _) => null);
}

internal sealed record RuleProblem(string? NodeId, string Text);

/// <summary>
/// 發布前的檢查。未接上、缺值與動作的訊息和前端 validate 相同；前端在拉線時擋下的型別、重複接線與循環，
/// 伺服器在此再檢查一次。
/// </summary>
internal static class RuleValidator
{
    private const int MaxNodes = 200;
    private const int MaxEdges = 400;
    private const double MaxSeconds = 86_400;

    public static List<RuleProblem> Validate(RuleGraph graph, RuleTargets targets)
    {
        List<RuleProblem> problems = [];
        if (graph.Nodes.Length > MaxNodes || graph.Edges.Length > MaxEdges)
        {
            return [new(null, "規則的節點或連線過多")];
        }

        if (graph.Nodes.Any(node => node is null || string.IsNullOrEmpty(node.Id) || node.Config is null)
            || graph.Edges.Any(edge => edge is null))
        {
            return [new(null, "節點或連線資料不完整")];
        }

        string[] duplicated = [.. graph.Nodes.GroupBy(node => node.Id).Where(group => group.Count() > 1).Select(group => group.Key)];
        if (duplicated.Length > 0)
        {
            return [.. duplicated.Select(id => new RuleProblem(id, "節點識別碼重複"))];
        }

        Dictionary<string, RuleNode> nodes = graph.Nodes.ToDictionary(node => node.Id);
        if (graph.Edges.Any(edge => edge.From is null || edge.To is null || !nodes.ContainsKey(edge.From) || !nodes.ContainsKey(edge.To)))
        {
            return [new(null, "連線指向不存在的節點")];
        }

        ILookup<string, RuleEdge> incoming = graph.Edges.ToLookup(edge => edge.To);
        ILookup<string, RuleEdge> outgoing = graph.Edges.ToLookup(edge => edge.From);
        if (!graph.Nodes.Any(node => node.Config is ActionNode or NotifyNode))
        {
            problems.Add(new(null, "至少要有一個動作"));
        }

        foreach (RuleNode node in graph.Nodes)
        {
            RuleEdge[] inputs = [.. incoming[node.Id]];
            string? InputAt(string port) => inputs.FirstOrDefault(edge => (edge.ToPort ?? "a") == port)?.From;
            void Add(string text) => problems.Add(new(node.Id, text));

            if (node.Config is CompareNode ? InputAt("a") is null : TakesInput(node.Config) && inputs.Length == 0)
            {
                Add("輸入未接上");
            }

            if (node.Config is AndNode or OrNode && inputs.Length == 1)
            {
                Add("至少要接兩個輸入");
            }

            if (node.Config is not (ActionNode or NotifyNode) && !outgoing[node.Id].Any())
            {
                Add("輸出未接到任何節點");
            }

            switch (node.Config)
            {
                case CompareNode compare:
                    CheckCompare(compare, InputAt("a"), InputAt("b"), nodes, targets, Add);
                    break;
                case PointNode point:
                    if (string.IsNullOrEmpty(point.PointId))
                    {
                        Add("未選擇點位");
                    }
                    // 群組只能當控制對象，不能當輸入
                    else if (VirtualTargets.TryGroup(point.PointId, out _) || !targets.PointExists(point.PointId))
                    {
                        Add("對象無效");
                    }

                    break;
                case ActionNode action:
                    CheckAction(action, targets, Add);
                    break;
                case AlarmNode alarm:
                    if (string.IsNullOrEmpty(alarm.Id))
                    {
                        Add("未選擇警報");
                    }
                    else if (alarm.Source is not ("group" or "point") || !targets.AlarmExists(alarm.Source, alarm.Id))
                    {
                        Add("對象無效");
                    }

                    break;
                case NotifyNode notify:
                    if (string.IsNullOrWhiteSpace(notify.Text))
                    {
                        Add("未填寫說明");
                    }

                    if (notify.Level is not null && !AlarmLevels.All.Contains(notify.Level))
                    {
                        Add("警報等級無效");
                    }

                    break;
                case TimeNode time:
                    if (time.Days is null or { Length: 0 })
                    {
                        Add("未勾選星期");
                    }

                    if (time.Days?.Any(day => day is < 0 or > 6) == true || !RuleEvaluator.TryMinutes(time.From, out _)
                        || !RuleEvaluator.TryMinutes(time.To, out _))
                    {
                        Add("時段設定無效");
                    }

                    break;
                case SustainNode { Seconds: var seconds } when seconds is not (>= 0 and <= MaxSeconds):
                case OffDelayNode { Seconds: var delay } when delay is not (>= 0 and <= MaxSeconds):
                    Add("秒數須在 0 到 86400 之間");
                    break;
            }

            CheckWiring(node, inputs, nodes, outgoing, Add);
        }

        return problems;
    }

    private static bool TakesInput(RuleNodeConfig config) => config is not (PointNode or AlarmNode or TimeNode);

    private static void CheckCompare(CompareNode compare, string? left, string? other, Dictionary<string, RuleNode> nodes,
        RuleTargets targets, Action<string> add)
    {
        if (compare.Op is not ("eq" or "ne" or "gt" or "ge" or "lt" or "le" or "between"))
        {
            add("未知的比較方式");
        }

        if (compare.Value is null && other is null)
        {
            add("缺少比較值");
        }

        if (other is not null && compare.Op == "between")
        {
            add("範圍比較不能再接點位");
        }

        if (compare.Op == "between" && compare.Value2 is null)
        {
            add("缺少範圍上限");
        }

        if (compare.Op is not ("eq" or "ne") && new[] { left, other }.Any(id =>
                id is not null && nodes[id].Config is PointNode point && targets.HasStates(point.PointId)))
        {
            add("有狀態的點位只能用＝或≠");
        }
    }

    private static void CheckAction(ActionNode action, RuleTargets targets, Action<string> add)
    {
        if (string.IsNullOrEmpty(action.PointId))
        {
            add("未選擇控制對象");
            return;
        }

        if (!targets.PointExists(action.PointId))
        {
            add("對象無效");
        }
        else if (!targets.TargetValid(action.PointId, action.Arming))
        {
            add(action.Arming ? "對象無效：已不提供警報開關" : "對象無效：已不可控制");
        }
        else if (!action.Arming)
        {
            foreach (string problem in new[] { action.OnTrue, action.OnFalse }.OfType<double>().Distinct()
                .Select(value => targets.ValueProblem(action.PointId, value)).OfType<string>())
            {
                add(problem);
            }
        }

        if (action.OnTrue is null && action.OnFalse is null)
        {
            add("成立時與解除時都沒有動作");
        }
    }

    private static void CheckWiring(RuleNode node, RuleEdge[] inputs, Dictionary<string, RuleNode> nodes,
        ILookup<string, RuleEdge> outgoing, Action<string> add)
    {
        bool compare = node.Config is CompareNode;
        foreach (RuleEdge edge in inputs)
        {
            RuleNodeConfig source = nodes[edge.From].Config;
            if (!TakesInput(node.Config))
            {
                add("輸入節點不能再接入");
            }
            else if (source is ActionNode or NotifyNode)
            {
                add("動作沒有輸出");
            }
            else if (source is PointNode != compare)
            {
                add(source is PointNode ? "點位數值要先接「比較」才能變成成立／不成立" : "「比較」只接點位數值");
            }

            if (compare ? edge.ToPort is not (null or "a" or "b") : edge.ToPort is not null)
            {
                add("連接埠無效");
            }
        }

        if (compare)
        {
            if (inputs.GroupBy(edge => edge.ToPort ?? "a").Any(port => port.Count() > 1))
            {
                add("輸入只能接一條");
            }
            else if (inputs.Select(edge => edge.From).Distinct().Count() != inputs.Length)
            {
                add("比較的兩個輸入不能是同一個點位");
            }
        }
        else if (node.Config is AndNode or OrNode)
        {
            if (inputs.Select(edge => edge.From).Distinct().Count() != inputs.Length)
            {
                add("已經連接");
            }
        }
        else if (inputs.Length > 1)
        {
            add("輸入只能接一條");
        }

        if (Reaches(node.Id, node.Id, outgoing))
        {
            add("會形成循環");
        }
    }

    private static bool Reaches(string from, string target, ILookup<string, RuleEdge> outgoing)
    {
        HashSet<string> seen = [];
        Stack<string> stack = new(outgoing[from].Select(edge => edge.To));
        while (stack.TryPop(out string? id))
        {
            if (id == target)
            {
                return true;
            }

            if (seen.Add(id))
            {
                foreach (RuleEdge edge in outgoing[id])
                {
                    stack.Push(edge.To);
                }
            }
        }

        return false;
    }
}
