using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication;

namespace Scada.Server.Tests.Communication;

public sealed class ModuleReadingsTests
{
    [Fact]
    public void PlanMergesAdjacentOffsetsAndNeverCrossesAHole()
    {
        Assert.Equal([(10, 3), (20, 2), (23, 1)], ReadingBlocks.Plan([23, 10, 11, 12, 20, 21], 16));
    }

    [Fact]
    public void PlanSplitsRunsLongerThanTheBlockSize()
    {
        Assert.Equal([(0, 4), (4, 4), (8, 2)], ReadingBlocks.Plan(Enumerable.Range(0, 10), 4));
    }

    [Fact]
    public void PlanIgnoresDuplicatesAndEmptyInput()
    {
        Assert.Equal([(5, 2)], ReadingBlocks.Plan([5, 5, 6], 16));
        Assert.Empty(ReadingBlocks.Plan([], 16));
    }

    [Theory]
    [InlineData(CommunicationFailure.ConnectionFailed, null, "offline", null)]
    [InlineData(CommunicationFailure.Timeout, null, "timeout", null)]
    [InlineData(CommunicationFailure.ModbusException, 2, "exception", 2)]
    public void FaultMapsTheFailureKind(string failureKind, int? exceptionCode, string kind, int? code)
    {
        ReadingFault fault = ReadingFault.From(new CommunicationFailure(failureKind, exceptionCode));

        Assert.Equal(kind, fault.Kind);
        Assert.Equal(code, fault.Code);
    }
}
