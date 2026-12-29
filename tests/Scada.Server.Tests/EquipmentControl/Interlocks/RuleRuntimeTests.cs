using Scada.Server.Modules.EquipmentControl.Interlocks.Rules;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

public sealed class RuleRuntimeTests
{
    private static readonly DateTimeOffset Start = new(2026, 1, 6, 10, 0, 0, TimeSpan.FromHours(8));

    /// <summary>p = 1 經判斷節點接到一個動作。</summary>
    private static RuleRuntime Runtime(RuleNodeConfig? between = null)
    {
        List<RuleNode> nodes =
        [
            new("p", new PointNode("p"), 0, 0),
            new("c", new CompareNode("eq", 1), 0, 0),
            new("a", new ActionNode("x", false, 1, 0), 0, 0),
        ];
        List<RuleEdge> edges = [new("p", "c")];
        if (between is null)
        {
            edges.Add(new("c", "a"));
        }
        else
        {
            nodes.Add(new("h", between, 0, 0));
            edges.AddRange([new("c", "h"), new("h", "a")]);
        }

        return new RuleRuntime(new RuleGraph([.. nodes], [.. edges]));
    }

    private static string Sent(RuleRuntime runtime, double second, double? value) => string.Join(',', runtime
        .Step(new RuleInputs(_ => value, (_, _) => null, Start.AddSeconds(second))).Dispatches.Select(item => item.Value));

    [Fact]
    public void TheFirstKnownResultIsOnlyTheStartingStateAndUnchangedResultsAreNotResent()
    {
        RuleRuntime runtime = Runtime();

        Assert.Equal(["", "", "", "0", "1", ""],
            [Sent(runtime, 0, null), Sent(runtime, 1, 1), Sent(runtime, 2, 1), Sent(runtime, 3, 0), Sent(runtime, 4, 1), Sent(runtime, 5, 1)]);
    }

    [Fact]
    public void UnknownInputsKeepTheState()
    {
        RuleRuntime runtime = Runtime();
        Sent(runtime, 0, 0);

        Assert.Equal(["1", "", "", "", "0"],
            [Sent(runtime, 1, 1), Sent(runtime, 2, null), Sent(runtime, 3, 1), Sent(runtime, 4, null), Sent(runtime, 5, 0)]);
    }

    [Fact]
    public void ASustainedConditionAlreadyTrueAtTheStartIsNotReplayed()
    {
        RuleRuntime runtime = Runtime(new SustainNode(5));

        Assert.Equal(["", "", "", "0", "", "1"],
            [Sent(runtime, 0, null), Sent(runtime, 1, 1), Sent(runtime, 10, 1), Sent(runtime, 11, 0), Sent(runtime, 12, 1), Sent(runtime, 17, 1)]);
    }

    [Fact]
    public void ACommunicationGapDoesNotReleaseASustainedCondition()
    {
        RuleRuntime runtime = Runtime(new SustainNode(5));
        Sent(runtime, 0, 0);
        Sent(runtime, 1, 1);

        Assert.Equal(["1", "", ""], [Sent(runtime, 6, 1), Sent(runtime, 7, null), Sent(runtime, 8, 1)]);
    }

    [Fact]
    public void ACommunicationGapDoesNotSkipTheReleaseDelay()
    {
        RuleRuntime runtime = Runtime(new OffDelayNode(120));
        Sent(runtime, 0, 0);
        Sent(runtime, 1, 1);

        Assert.Equal(["", "", "", "0"],
            [Sent(runtime, 2, null), Sent(runtime, 3, 0), Sent(runtime, 60, 0), Sent(runtime, 123, 0)]);
    }
}
