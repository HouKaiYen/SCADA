using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

public sealed class RuleDefinitionTests
{
    private const string Version1 = """
        {"MatchAll":false,
         "Conditions":[{"PointId":"11111111-1111-1111-1111-111111111111","Comparison":"greaterThan","Value":9},
                       {"PointId":"22222222-2222-2222-2222-222222222222","Comparison":"lessOrEqual","Value":3}],
         "Actions":[{"PointId":"33333333-3333-3333-3333-333333333333","Value":1}]}
        """;

    [Fact]
    public void Version1RulesAreReadAsNodeGraphs()
    {
        RuleGraph graph = RuleDefinition.Read(Version1);

        Assert.Empty(RuleValidator.Validate(graph, RuleTargets.Any));
        Assert.IsType<OrNode>(Assert.Single(graph.Nodes, node => node.Config is AndNode or OrNode).Config);
        Assert.Equal(["gt", "le"], graph.Nodes.Select(node => node.Config).OfType<CompareNode>().Select(node => node.Op));
        ActionNode action = Assert.Single(graph.Nodes.Select(node => node.Config).OfType<ActionNode>());
        Assert.Equal((1d, (double?)null, false), (action.OnTrue!.Value, action.OnFalse, action.Arming));
    }

    [Fact]
    public void SavedRulesAreVersion2AndKeepPorts()
    {
        RuleGraph graph = new(
            [
                new("a", new PointNode("11111111-1111-1111-1111-111111111111"), 0, 0),
                new("b", new PointNode("22222222-2222-2222-2222-222222222222"), 0, 72),
                new("c", new CompareNode("gt", null), 220, 0),
                new("n", new NotifyNode(null, "紀錄"), 440, 0),
            ],
            [new("a", "c", "a"), new("b", "c", "b"), new("c", "n")]);

        string json = RuleDefinition.Write(graph);
        // jsonb 會重排鍵的順序，種類欄位不在最前面也要能讀回
        RuleGraph read = RuleDefinition.Read(json.Replace("{\"kind\":\"compare\",\"op\":\"gt\"", "{\"op\":\"gt\",\"kind\":\"compare\""));

        Assert.StartsWith("{\"version\":2,", json);
        Assert.Contains("\"value\":null", json);
        Assert.Equal(json, RuleDefinition.Write(read));
        Assert.Equal(["a", "b", null], read.Edges.Select(edge => edge.ToPort));
    }

    [Fact]
    public void InputPortNameOfSingleInputNodesIsAccepted()
    {
        RuleGraph graph = RuleDefinition.Read("""
            {"version":2,"nodes":[{"id":"g","config":{"kind":"alarm","source":"group","id":"f"},"x":0,"y":0},
              {"id":"n","config":{"kind":"notify","level":"重大","text":"警報"},"x":0,"y":0}],
             "edges":[{"from":"g","to":"n","toPort":"in"}]}
            """);

        Assert.Empty(RuleValidator.Validate(graph, RuleTargets.Any));
        Assert.Null(graph.Edges[0].ToPort);
    }

    private static readonly RuleNode Point = new("p", new PointNode("11111111-1111-1111-1111-111111111111"), 0, 0);
    private static readonly RuleNode Compare = new("c", new CompareNode("gt", 1), 0, 0);
    private static readonly RuleNode Not = new("x", new NotNode(), 0, 0);
    private static readonly RuleNode Not2 = new("y", new NotNode(), 0, 0);
    private static readonly RuleNode Notify = new("n", new NotifyNode(null, "紀錄"), 0, 0);

    private static readonly Dictionary<string, (RuleGraph Graph, string Expected)> Mistakes = new()
    {
        ["型別"] = (new([Point, Notify], [new("p", "n")]), "n:點位數值要先接「比較」才能變成成立／不成立"),
        ["比較只接數值"] = (new([Point, Compare, Not, Notify], [new("p", "c", "a"), new("c", "x"), new("x", "c", "b"), new("c", "n")]),
            "c:「比較」只接點位數值"),
        ["循環"] = (new([Not, Not2, Notify], [new("x", "y"), new("y", "x"), new("y", "n")]), "x:會形成循環"),
        ["單一輸入接兩條"] = (new([Point, Compare, Not, Notify], [new("p", "c"), new("c", "x"), new("c", "n"), new("x", "n")]),
            "n:輸入只能接一條"),
        ["同一點位比較自己"] = (new([Point, Compare, Notify], [new("p", "c", "a"), new("p", "c", "b"), new("c", "n")]),
            "c:比較的兩個輸入不能是同一個點位"),
        ["連到不存在的節點"] = (new([Notify], [new("ghost", "n")]), ":連線指向不存在的節點"),
        ["重複識別碼"] = (new([Notify, Notify], []), "n:節點識別碼重複"),
        ["未知比較"] = (new([Point, new("c", new CompareNode("like", 1), 0, 0), Notify], [new("p", "c"), new("c", "n")]),
            "c:未知的比較方式"),
        ["時段格式"] = (new([new("t", new TimeNode([7], "25:00", "01:00"), 0, 0), Notify], [new("t", "n")]), "t:時段設定無效"),
        ["負秒數"] = (new([Point, Compare, new("s", new SustainNode(-1), 0, 0), Notify],
            [new("p", "c"), new("c", "s"), new("s", "n")]), "s:秒數須在 0 到 86400 之間"),
        ["警報等級"] = (new([new("g", new AlarmNode("group", "f"), 0, 0), new("n", new NotifyNode("緊急", "警報"), 0, 0)],
            [new("g", "n")]), "n:警報等級無效"),
    };

    public static TheoryData<string> Rejected => new(Mistakes.Keys);

    [Theory]
    [MemberData(nameof(Rejected))]
    public void PublishRejectsStructuralMistakes(string mistake)
    {
        (RuleGraph graph, string expected) = Mistakes[mistake];
        Assert.Contains(expected, RuleValidator.Validate(graph, RuleTargets.Any).Select(item => $"{item.NodeId}:{item.Text}"));
    }

    [Fact]
    public void PublishRejectsInvalidTargetsAndOrderComparisonOfStatefulPoints()
    {
        RuleGraph graph = new(
            [
                Point, Compare,
                new("g", new AlarmNode("group", "gone"), 0, 0),
                new("or", new OrNode(), 0, 0),
                new("a", new ActionNode("44444444-4444-4444-4444-444444444444", true, 1, null), 0, 0),
            ],
            [new("p", "c"), new("c", "or"), new("g", "or"), new("or", "a")]);
        RuleTargets targets = RuleTargets.Any with
        {
            TargetValid = (_, arming) => !arming,
            AlarmExists = (_, id) => id != "gone",
            HasStates = _ => true,
        };

        Assert.Equal(["c:有狀態的點位只能用＝或≠", "g:對象無效", "a:對象無效：已不提供警報開關"],
            RuleValidator.Validate(graph, targets).Select(item => $"{item.NodeId}:{item.Text}"));
    }
}
