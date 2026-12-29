using System.Globalization;

namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <param name="Point">點位值；null 為資料不可用。</param>
/// <param name="Alarm">依來源（group、point）與識別碼取得是否發生中；null 為未知。</param>
/// <param name="Now">現在時間，位移為案場時區。</param>
/// <param name="Window">指定時段節點的結果（試算）；null 依時間計算。</param>
internal sealed record RuleInputs(Func<string, double?> Point, Func<string, string, bool?> Alarm, DateTimeOffset Now,
    Func<string, bool?>? Window = null);

/// <summary>節點結果：數值節點用 Number，其他用 Truth；皆為 null 時是未知。Remaining 為持續或延後解除尚餘秒數。</summary>
internal sealed record NodeResult(double? Number = null, bool? Truth = null, int? Remaining = null);

/// <param name="Timers">持續與延後解除的計時狀態：節點 id → 起點（毫秒）。</param>
internal sealed record RuleEvaluation(IReadOnlyDictionary<string, NodeResult> Results,
    IReadOnlyDictionary<string, long> Timers)
{
    public static RuleEvaluation Empty { get; } = new(new Dictionary<string, NodeResult>(), new Dictionary<string, long>());
}

internal sealed record RuleDispatch(string NodeId, string PointId, bool Arming, double Value, bool OnTrue);

internal sealed record RuleNotice(string NodeId, string? Level, string Text, bool OnTrue);

/// <summary>三值邏輯的規則判斷，語意與前端 rule-graph.ts 的 evaluate、dispatches、notices 相同。</summary>
internal static class RuleEvaluator
{
    /// <summary>offDelay 節點「上一輪仍成立」的記號鍵。</summary>
    public static string HeldKey(string nodeId) => nodeId + ":on";

    public static RuleEvaluation Evaluate(RuleGraph graph, RuleInputs inputs, IReadOnlyDictionary<string, long> previous)
    {
        Dictionary<string, RuleNode> nodes = graph.Nodes.ToDictionary(node => node.Id);
        ILookup<string, RuleEdge> incoming = graph.Edges.ToLookup(edge => edge.To);
        Dictionary<string, NodeResult> results = [];
        Dictionary<string, long> timers = [];
        HashSet<string> visiting = [];
        long now = inputs.Now.ToUnixTimeMilliseconds();
        foreach (RuleNode node in graph.Nodes)
        {
            Visit(node.Id);
        }

        return new RuleEvaluation(results, timers);

        NodeResult Visit(string id)
        {
            if (results.TryGetValue(id, out NodeResult? done))
            {
                return done;
            }

            // 發布檢查已排除循環；仍避免無限遞迴
            if (!nodes.TryGetValue(id, out RuleNode? node) || !visiting.Add(id))
            {
                return new NodeResult();
            }

            NodeResult[] ins = [.. incoming[id].Select(edge => Visit(edge.From))];
            bool? first = ins.Length > 0 ? ins[0].Truth : null;
            NodeResult result = node.Config switch
            {
                PointNode point => new(Number: inputs.Point(point.PointId)),
                AlarmNode alarm => new(Truth: inputs.Alarm(alarm.Source, alarm.Id)),
                TimeNode time => new(Truth: inputs.Window?.Invoke(id) ?? InWindow(time, inputs.Now.DateTime)),
                CompareNode compare => new(Truth: Compare(compare, InputAt(id, "a"), InputAt(id, "b"))),
                AndNode => new(Truth: ins.Length == 0 ? null : All(ins, false)),
                OrNode => new(Truth: ins.Length == 0 ? null : All(ins, true)),
                NotNode => new(Truth: !first),
                SustainNode sustain => Sustain(id, sustain.Seconds, first),
                OffDelayNode delay => OffDelay(id, delay.Seconds, first),
                _ => new(Truth: first)
            };
            results[id] = result;
            return result;
        }

        NodeResult? InputAt(string id, string port)
        {
            RuleEdge? edge = incoming[id].FirstOrDefault(item => (item.ToPort ?? "a") == port);
            return edge is null ? null : Visit(edge.From);
        }

        NodeResult Sustain(string id, double seconds, bool? value)
        {
            if (value != true)
            {
                return new(Truth: value);
            }

            long since = previous.TryGetValue(id, out long started) ? started : now;
            timers[id] = since;
            double left = seconds - (now - since) / 1000d;
            return left > 0 ? new(Truth: false, Remaining: (int)Math.Ceiling(left)) : new(Truth: true);
        }

        NodeResult OffDelay(string id, double seconds, bool? value)
        {
            if (value != false)
            {
                if (value == true)
                {
                    timers[HeldKey(id)] = 1;
                }

                return new(Truth: value);
            }

            // 上一輪仍成立（或在延後中）才開始計時
            long since;
            if (previous.TryGetValue(id, out long started))
            {
                since = started;
            }
            else if (previous.ContainsKey(HeldKey(id)))
            {
                since = now;
            }
            else
            {
                return new(Truth: false);
            }

            double left = seconds - (now - since) / 1000d;
            if (left <= 0)
            {
                return new(Truth: false);
            }

            timers[id] = since;
            return new(Truth: true, Remaining: (int)Math.Ceiling(left));
        }
    }

    /// <summary>時段是否包含此刻（含起不含迄）；跨午夜的時段，凌晨部分算前一天的星期。</summary>
    public static bool InWindow(TimeNode window, DateTime now)
    {
        if (!TryMinutes(window.From, out int from) || !TryMinutes(window.To, out int to))
        {
            return false;
        }

        int at = now.Hour * 60 + now.Minute;
        int today = (int)now.DayOfWeek;
        if (from <= to)
        {
            return window.Days.Contains(today) && at >= from && at < to;
        }

        return at >= from ? window.Days.Contains(today) : at < to && window.Days.Contains((today + 6) % 7);
    }

    public static bool TryMinutes(string? text, out int minutes)
    {
        bool parsed = TimeOnly.TryParseExact(text, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out TimeOnly time);
        minutes = time.Hour * 60 + time.Minute;
        return parsed;
    }

    /// <summary>三值的且與或：出現決定值（且為不成立、或為成立）即定案，否則有未知即未知。</summary>
    private static bool? All(NodeResult[] inputs, bool decisive) =>
        inputs.Any(input => input.Truth == decisive) ? decisive
        : inputs.Any(input => input.Truth is null) ? null
        : !decisive;

    /// <summary>比較對象接了點位就用點位的值；任一邊不可用為未知。</summary>
    private static bool? Compare(CompareNode compare, NodeResult? left, NodeResult? other)
    {
        if (left?.Number is not double a || (other is null ? compare.Value : other.Number) is not double b)
        {
            return null;
        }

        return compare.Op switch
        {
            "eq" => a == b,
            "ne" => a != b,
            "gt" => a > b,
            "ge" => a >= b,
            "lt" => a < b,
            "le" => a <= b,
            "between" => compare.Value2 is double c && a >= Math.Min(b, c) && a <= Math.Max(b, c),
            _ => null
        };
    }

    /// <summary>動作節點的結果由不成立變成立（或反之）時送出的指令；任一邊未知時不送。</summary>
    public static IEnumerable<RuleDispatch> Dispatches(RuleGraph graph, IReadOnlyDictionary<string, NodeResult> before,
        IReadOnlyDictionary<string, NodeResult> after)
    {
        foreach (RuleNode node in graph.Nodes)
        {
            if (node.Config is ActionNode action && Changed(node.Id, before, after) is bool now
                && (now ? action.OnTrue : action.OnFalse) is double value)
            {
                yield return new(node.Id, action.PointId, action.Arming, value, now);
            }
        }
    }

    /// <summary>警報／紀錄節點的結果改變時產生的警報或操作紀錄；未知時不產生。</summary>
    public static IEnumerable<RuleNotice> Notices(RuleGraph graph, IReadOnlyDictionary<string, NodeResult> before,
        IReadOnlyDictionary<string, NodeResult> after)
    {
        foreach (RuleNode node in graph.Nodes)
        {
            if (node.Config is NotifyNode notify && Changed(node.Id, before, after) is bool now)
            {
                yield return new(node.Id, notify.Level, notify.Text, now);
            }
        }
    }

    private static bool? Changed(string id, IReadOnlyDictionary<string, NodeResult> before,
        IReadOnlyDictionary<string, NodeResult> after) =>
        before.GetValueOrDefault(id)?.Truth is bool was && after.GetValueOrDefault(id)?.Truth is bool now && was != now
            ? now
            : null;
}
