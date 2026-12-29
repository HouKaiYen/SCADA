using System.Text.Json;
using System.Text.Json.Serialization;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <summary>舊版（v1）規則：條件全部或任一成立時寫入點位；只用於讀取既有資料。</summary>
internal sealed record InterlockCondition(Guid PointId, string Comparison, double Value);
internal sealed record InterlockAction(Guid PointId, double Value);
internal sealed record InterlockDefinition(bool MatchAll, InterlockCondition[] Conditions, InterlockAction[] Actions);

/// <summary>
/// 連動規則 v2：輸入、判斷與動作節點組成的有向無環圖，形狀與前端 rule-graph.ts 相同。
/// 兩邊的判斷語意以 tests/rule-vectors.json 鎖定。
/// </summary>
internal sealed record RuleGraph(RuleNode[] Nodes, RuleEdge[] Edges);

internal sealed record RuleNode(string Id, RuleNodeConfig Config, double X, double Y);

/// <summary>連線；ToPort 只用於比較節點（a 被比較、b 比較對象），省略時視為 a。</summary>
internal sealed record RuleEdge(string From, string To,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ToPort = null);

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(PointNode), "point")]
[JsonDerivedType(typeof(AlarmNode), "alarm")]
[JsonDerivedType(typeof(TimeNode), "time")]
[JsonDerivedType(typeof(CompareNode), "compare")]
[JsonDerivedType(typeof(AndNode), "and")]
[JsonDerivedType(typeof(OrNode), "or")]
[JsonDerivedType(typeof(NotNode), "not")]
[JsonDerivedType(typeof(SustainNode), "sustain")]
[JsonDerivedType(typeof(OffDelayNode), "offDelay")]
[JsonDerivedType(typeof(ActionNode), "action")]
[JsonDerivedType(typeof(NotifyNode), "notify")]
internal abstract record RuleNodeConfig;

/// <summary>點位的數值或狀態。</summary>
internal sealed record PointNode(string PointId) : RuleNodeConfig;

/// <summary>警報群組（Source 為 group，Id 為警報規則）或點位警報（point，Id 為點位）發生中。</summary>
internal sealed record AlarmNode(string Source, string Id) : RuleNodeConfig;

/// <summary>每週時段（0＝週日），起訖為案場時間 HH:mm，可跨午夜。</summary>
internal sealed record TimeNode(int[] Days, string From, string To) : RuleNodeConfig;

internal sealed record CompareNode(string Op, double? Value, double? Value2 = null) : RuleNodeConfig;
internal sealed record AndNode : RuleNodeConfig;
internal sealed record OrNode : RuleNodeConfig;
internal sealed record NotNode : RuleNodeConfig;

/// <summary>輸入連續成立滿 N 秒才成立。</summary>
internal sealed record SustainNode(double Seconds) : RuleNodeConfig;

/// <summary>輸入解除後再維持成立 N 秒。</summary>
internal sealed record OffDelayNode(double Seconds) : RuleNodeConfig;

/// <summary>控制點位或點位警報開關；OnTrue、OnFalse 為 null 時不動作。</summary>
internal sealed record ActionNode(string PointId, bool Arming, double? OnTrue, double? OnFalse) : RuleNodeConfig;

/// <summary>產生警報（Level 為重大、一般、提示）或只寫操作紀錄（null）。</summary>
internal sealed record NotifyNode(string? Level, string Text) : RuleNodeConfig;

/// <summary>規則內容的保存格式：一律寫 v2，讀取時相容舊版 <see cref="InterlockDefinition"/>。</summary>
internal static class RuleDefinition
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        // jsonb 會重排鍵的順序
        AllowOutOfOrderMetadataProperties = true
    };

    private sealed record Stored(int Version, RuleNode[]? Nodes, RuleEdge[]? Edges);

    public static string Write(RuleGraph graph) => JsonSerializer.Serialize(new Stored(2, graph.Nodes, graph.Edges), Options);

    public static RuleGraph Read(string json)
    {
        using JsonDocument document = JsonDocument.Parse(json);
        // v1 沒有 nodes；測試向量與 API 的圖不一定帶 version
        if (!document.RootElement.TryGetProperty("nodes", out _))
        {
            return FromVersion1(document.RootElement.Deserialize<InterlockDefinition>()!);
        }

        Stored stored = document.RootElement.Deserialize<Stored>(Options)!;
        return Normalize(new RuleGraph(stored.Nodes ?? [], stored.Edges ?? []));
    }

    /// <summary>
    /// 由請求內容讀出節點圖；缺少節點或格式不符時為 null。點位識別碼統一為小寫連字號寫法，供引用查詢比對。
    /// </summary>
    public static RuleGraph? TryRead(JsonElement definition)
    {
        if (definition.ValueKind != JsonValueKind.Object || !definition.TryGetProperty("nodes", out _))
        {
            return null;
        }

        try
        {
            RuleGraph graph = Read(definition.GetRawText());
            return graph.Nodes.Length > 200 || graph.Edges.Length > 400
                || graph.Nodes.Any(node => node?.Config is null || string.IsNullOrEmpty(node.Id))
                || graph.Edges.Any(edge => edge?.From is null || edge.To is null)
                    ? null
                    : graph with { Nodes = [.. graph.Nodes.Select(node => node with { Config = Canonical(node.Config) })] };
        }
        catch (Exception error) when (error is JsonException or NotSupportedException)
        {
            return null;
        }
    }

    private static RuleNodeConfig Canonical(RuleNodeConfig config)
    {
        static string Id(string value) => Guid.TryParse(value, out Guid id) ? id.ToString() : VirtualTargets.Canonical(value);
        return config switch
        {
            PointNode point => point with { PointId = Id(point.PointId) },
            ActionNode action => action with { PointId = Id(action.PointId) },
            AlarmNode alarm => alarm with { Id = Id(alarm.Id) },
            _ => config
        };
    }

    /// <summary>只接一條的輸入寫成 in 與省略相同。</summary>
    public static RuleGraph Normalize(RuleGraph graph) =>
        graph with { Edges = [.. graph.Edges.Select(edge => edge.ToPort == "in" ? edge with { ToPort = null } : edge)] };

    private static RuleGraph FromVersion1(InterlockDefinition definition)
    {
        const double Column = 220, Row = 72;
        List<RuleNode> nodes = [];
        List<RuleEdge> edges = [];
        string join = definition.Conditions.Length > 1 ? "join" : "compare-0";
        foreach ((InterlockCondition condition, int index) in definition.Conditions.Select((item, index) => (item, index)))
        {
            string op = condition.Comparison switch
            {
                "equal" => "eq",
                "notEqual" => "ne",
                "greaterThan" => "gt",
                "greaterOrEqual" => "ge",
                "lessThan" => "lt",
                "lessOrEqual" => "le",
                _ => condition.Comparison
            };
            nodes.Add(new($"point-{index}", new PointNode(condition.PointId.ToString()), 0, index * Row));
            nodes.Add(new($"compare-{index}", new CompareNode(op, condition.Value), Column, index * Row));
            edges.Add(new($"point-{index}", $"compare-{index}"));
            if (definition.Conditions.Length > 1)
            {
                edges.Add(new($"compare-{index}", join));
            }
        }

        if (definition.Conditions.Length > 1)
        {
            nodes.Add(new(join, definition.MatchAll ? new AndNode() : new OrNode(), 2 * Column, 0));
        }

        foreach ((InterlockAction action, int index) in definition.Actions.Select((item, index) => (item, index)))
        {
            nodes.Add(new($"action-{index}", new ActionNode(action.PointId.ToString(), false, action.Value, null),
                3 * Column, index * Row));
            edges.Add(new(join, $"action-{index}"));
        }

        return new RuleGraph([.. nodes], [.. edges]);
    }
}
