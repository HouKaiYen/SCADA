using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Tests.EquipmentControl.Interlocks;

public sealed class EquipmentInterlockEvaluationTests
{
    [Fact]
    public void AllAnyUnknownAndTransitionDeduplication()
    {
        Guid first = Guid.NewGuid();
        Guid second = Guid.NewGuid();
        InterlockCondition[] conditions = [new(first, "equal", 1), new(second, "greaterThan", 10)];
        Dictionary<Guid, double> values = new() { [first] = 1 };
        Assert.True(EquipmentInterlockEvaluation.Evaluate(conditions, false, values));
        Assert.Null(EquipmentInterlockEvaluation.Evaluate(conditions, true, values));
        values[second] = 11;
        Assert.True(EquipmentInterlockEvaluation.Evaluate(conditions, true, values));
        Assert.True(EquipmentInterlockEvaluation.ShouldDispatch(false, true));
        Assert.False(EquipmentInterlockEvaluation.ShouldDispatch(true, true));
        Assert.False(EquipmentInterlockEvaluation.ShouldDispatch(true, null));
        values[second] = 9;
        Assert.False(EquipmentInterlockEvaluation.Evaluate(conditions, true, values));
    }
}
