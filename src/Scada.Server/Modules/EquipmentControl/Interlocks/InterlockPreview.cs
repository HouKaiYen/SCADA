using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Text.Json;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl.Interlocks;

/// <summary>試算輸入。未指定的點位與警報沿用目前讀值；Previous 省略時視為所有動作尚未成立。</summary>
internal sealed record InterlockPreviewInput(JsonElement? Definition, Dictionary<string, double?>? Points,
    Dictionary<string, bool?>? Alarms, Dictionary<string, bool>? Window, DateTimeOffset? At,
    InterlockPreviewState? Previous);

internal sealed record InterlockPreviewState(Dictionary<string, bool?>? Results, Dictionary<string, long>? Timers);

internal sealed record InterlockPreviewResult(Dictionary<string, object?> Results, Dictionary<string, int> Remaining,
    IReadOnlyDictionary<string, long> Timers, IReadOnlyList<RuleDispatch> Dispatches, IReadOnlyList<RuleNotice> Notices,
    IReadOnlyList<RuleProblem> Problems);

/// <summary>以指定輸入判斷一次規則：不保存任何內容，也不送出控制。</summary>
internal sealed class InterlockPreview(ScadaDbContext database, InterlockTargets targets, IConfiguration configuration,
    CurrentReadings readings, TimeProvider clock)
{
    public async Task<OperationResult> EvaluateAsync(Guid id, InterlockPreviewInput input, CancellationToken token)
    {
        RuleGraph? graph;
        if (input.Definition is { } definition)
        {
            graph = RuleDefinition.TryRead(definition);
        }
        else
        {
            EquipmentInterlockRule? rule = await database.Set<EquipmentInterlockRule>().FindAsync([id], token);
            if (rule is null)
            {
                return OperationResult.Missing;
            }

            graph = RuleDefinition.Read(rule.DraftJson ?? rule.DefinitionJson!);
        }

        if (graph is null)
        {
            return OperationResult.Invalid;
        }

        List<RuleProblem> problems = RuleValidator.Validate(graph, await targets.ForAsync(graph, token));
        // 識別碼重複、節點過多或連線指向不存在的節點時無法判斷
        if (problems.Any(problem => problem.NodeId is null && problem.Text != "至少要有一個動作")
            || graph.Nodes.Select(node => node.Id).Distinct().Count() != graph.Nodes.Length)
        {
            return OperationResult.Completed(new InterlockPreviewResult([], [], new Dictionary<string, long>(), [], [], problems));
        }

        RuleSnapshot snapshot = await RuleSnapshot.ReadAsync(database, readings, [graph], token);
        DateTimeOffset now = TimeZoneInfo.ConvertTime(input.At ?? clock.GetUtcNow(),
            ScheduleDefinitionRules.SiteTimeZone(configuration));
        // 點位識別碼大小寫不拘，與節點圖的寫法一致
        Dictionary<string, double?> given = new(input.Points ?? [], StringComparer.OrdinalIgnoreCase);
        RuleInputs inputs = new(
            point => given.TryGetValue(point, out double? value) ? value : snapshot.Point(point),
            (source, key) => input.Alarms is { } alarms && alarms.TryGetValue($"{source}:{key}", out bool? active)
                ? active : snapshot.Alarm(source, key),
            now,
            node => input.Window is { } window && window.TryGetValue(node, out bool inside) ? inside : null);
        RuleEvaluation evaluation = RuleEvaluator.Evaluate(graph, inputs,
            input.Previous?.Timers ?? new Dictionary<string, long>());
        Dictionary<string, NodeResult> before = graph.Nodes.Where(node => node.Config is ActionNode or NotifyNode)
            .ToDictionary(node => node.Id, node => new NodeResult(Truth: input.Previous is null
                ? false : input.Previous.Results?.GetValueOrDefault(node.Id)));

        return OperationResult.Completed(new InterlockPreviewResult(
            evaluation.Results.ToDictionary(item => item.Key,
                item => item.Value.Truth is bool truth ? truth : (object?)item.Value.Number),
            evaluation.Results.Where(item => item.Value.Remaining is not null)
                .ToDictionary(item => item.Key, item => item.Value.Remaining!.Value),
            evaluation.Timers,
            [.. RuleEvaluator.Dispatches(graph, before, evaluation.Results)],
            [.. RuleEvaluator.Notices(graph, before, evaluation.Results)],
            problems));
    }
}
