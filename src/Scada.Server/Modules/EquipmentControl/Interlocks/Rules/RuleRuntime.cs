namespace Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

/// <param name="Results">本輪各節點結果。</param>
/// <param name="Baselines">本輪第一次得到已知結果的警報／紀錄節點與其結果：只作為起始狀態，不算觸發。</param>
internal sealed record RuleStep(IReadOnlyDictionary<string, NodeResult> Results, IReadOnlyList<RuleDispatch> Dispatches,
    IReadOnlyList<RuleNotice> Notices, IReadOnlyList<RuleNotice> Baselines);

/// <summary>
/// 一條已啟用規則的執行狀態，只存在記憶體：啟用、重新發布與伺服器啟動後重新建立，以第一次得到的已知結果
/// 為起始狀態，不補送動作。輸入未知時保留上一次的結果。
/// </summary>
internal sealed class RuleRuntime
{
    private readonly RuleGraph graph;
    private readonly Dictionary<string, bool> known = [];
    // 視為已經成立的計時節點：起始時的持續節點，以及輸入中斷前已成立者
    private readonly HashSet<string> held;
    private IReadOnlyDictionary<string, long> timers = RuleEvaluation.Empty.Timers;

    public RuleRuntime(RuleGraph graph)
    {
        this.graph = graph;
        held = [.. graph.Nodes.Where(node => node.Config is SustainNode).Select(node => node.Id)];
    }

    public RuleStep Step(RuleInputs inputs)
    {
        RuleEvaluation evaluation = RuleEvaluator.Evaluate(graph, inputs, Carried());
        timers = evaluation.Timers;
        Hold(evaluation);

        Dictionary<string, NodeResult> before = known.ToDictionary(item => item.Key, item => new NodeResult(Truth: item.Value));
        RuleDispatch[] dispatches = [.. RuleEvaluator.Dispatches(graph, before, evaluation.Results)];
        RuleNotice[] notices = [.. RuleEvaluator.Notices(graph, before, evaluation.Results)];
        List<RuleNotice> baselines = [];
        foreach (RuleNode node in graph.Nodes.Where(node => node.Config is ActionNode or NotifyNode))
        {
            if (evaluation.Results[node.Id].Truth is not bool truth)
            {
                continue;
            }

            if (!known.ContainsKey(node.Id) && node.Config is NotifyNode notify)
            {
                baselines.Add(new(node.Id, notify.Level, notify.Text, truth));
            }

            known[node.Id] = truth;
        }

        return new(evaluation.Results, dispatches, notices, baselines);
    }

    private Dictionary<string, long> Carried()
    {
        Dictionary<string, long> previous = new(timers);
        foreach (RuleNode node in graph.Nodes.Where(node => held.Contains(node.Id)))
        {
            if (previous.ContainsKey(node.Id))
            {
                continue;
            }

            if (node.Config is SustainNode)
            {
                previous[node.Id] = 0;
            }
            else
            {
                previous[RuleEvaluator.HeldKey(node.Id)] = 1;
            }
        }

        return previous;
    }

    private void Hold(RuleEvaluation evaluation)
    {
        foreach (RuleNode node in graph.Nodes.Where(node => node.Config is SustainNode or OffDelayNode))
        {
            bool? output = evaluation.Results[node.Id].Truth;
            // 持續節點尚在計時時輸出為不成立，不保留；輸入未知時輸出也未知，保留原狀
            if (output is bool truth)
            {
                _ = truth ? held.Add(node.Id) : held.Remove(node.Id);
            }
        }
    }
}

/// <summary>震盪保護：同一規則 1 分鐘內最多執行 10 次，只在記憶體累計。</summary>
internal sealed class OscillationGuard
{
    private const int Limit = 10;
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(1);
    private readonly Queue<DateTimeOffset> executed = new();

    /// <summary>記錄一次執行；超過上限時不記錄並回傳 false。</summary>
    public bool TryRecord(DateTimeOffset now)
    {
        while (executed.TryPeek(out DateTimeOffset oldest) && now - oldest >= Window)
        {
            executed.Dequeue();
        }

        if (executed.Count >= Limit)
        {
            return false;
        }

        executed.Enqueue(now);
        return true;
    }
}
