using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;
using System.Globalization;
using System.Text.Json;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

/// <summary>
/// 規則的測試向量（tests/rule-vectors.json）：判斷只在伺服器執行；發布檢查與前端 rule-vectors.test.ts 讀同一份，兩邊結果必須相同。
/// </summary>
public sealed class RuleVectorTests
{
    private static readonly JsonDocument Shared =
        JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "rule-vectors.json")));

    public static TheoryData<string> Vectors => Names("vectors");
    public static TheoryData<string> Validations => Names("validations");

    [Theory]
    [MemberData(nameof(Vectors))]
    public void EvaluatorMatchesTheVectors(string name)
    {
        JsonElement vector = Named("vectors", name);
        RuleGraph graph = RuleDefinition.Read(vector.GetProperty("graph").GetRawText());
        RuleEvaluation previous = RuleEvaluation.Empty;
        foreach (JsonElement step in vector.GetProperty("steps").EnumerateArray())
        {
            string at = step.GetProperty("at").GetString()!;
            RuleInputs inputs = new(
                id => Optional(step, "points", id) is { ValueKind: JsonValueKind.Number } value ? value.GetDouble() : null,
                (source, id) => Optional(step, "alarms", $"{source}:{id}")?.GetBoolean(),
                new DateTimeOffset(DateTime.Parse(at, CultureInfo.InvariantCulture), TimeSpan.FromHours(8)),
                id => Optional(step, "window", id)?.GetBoolean());

            RuleEvaluation next = RuleEvaluator.Evaluate(graph, inputs, previous.Timers);

            foreach (JsonProperty expected in step.GetProperty("results").EnumerateObject())
            {
                NodeResult result = next.Results[expected.Name];
                Assert.Equal($"{at} {expected.Name} {expected.Value.GetRawText()}",
                    $"{at} {expected.Name} {JsonSerializer.Serialize<object?>(result.Truth is bool truth ? truth : result.Number)}");
            }

            Assert.Equal(
                step.TryGetProperty("remaining", out JsonElement remaining)
                    ? remaining.EnumerateObject().Select(item => $"{item.Name}={item.Value.GetInt32()}").Order()
                    : [],
                next.Results.Where(item => item.Value.Remaining is not null)
                    .Select(item => $"{item.Key}={item.Value.Remaining}").Order());
            Assert.Equal(Rows(step, "dispatches"), RuleEvaluator.Dispatches(graph, previous.Results, next.Results)
                .Select(item => FormattableString.Invariant($"{item.NodeId},{item.Value},{(item.OnTrue ? "onTrue" : "onFalse")}")));
            Assert.Equal(Rows(step, "notices"), RuleEvaluator.Notices(graph, previous.Results, next.Results)
                .Select(item => $"{item.NodeId},{(item.OnTrue ? "onTrue" : "onFalse")}"));
            previous = next;
        }
    }

    [Theory]
    [MemberData(nameof(Validations))]
    public void PublishChecksMatchTheFrontend(string name)
    {
        JsonElement validation = Named("validations", name);
        RuleGraph graph = RuleDefinition.Read(validation.GetProperty("graph").GetRawText());

        Assert.Equal(
            validation.GetProperty("problems").EnumerateArray().Select(row => $"{row[0].GetString()}:{row[1].GetString()}"),
            RuleValidator.Validate(graph, RuleTargets.Any).Select(item => $"{item.NodeId}:{item.Text}"));
    }

    private static TheoryData<string> Names(string section) =>
        new(Shared.RootElement.GetProperty(section).EnumerateArray().Select(item => item.GetProperty("name").GetString()!));

    private static JsonElement Named(string section, string name) => Shared.RootElement.GetProperty(section)
        .EnumerateArray().Single(item => item.GetProperty("name").GetString() == name);

    private static JsonElement? Optional(JsonElement step, string section, string key) =>
        step.TryGetProperty(section, out JsonElement values) && values.TryGetProperty(key, out JsonElement value) ? value : null;

    private static IEnumerable<string> Rows(JsonElement step, string name) => step.TryGetProperty(name, out JsonElement rows)
        ? rows.EnumerateArray().Select(row => string.Join(',', row.EnumerateArray().Select(cell => cell.ToString())))
        : [];
}
