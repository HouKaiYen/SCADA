using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;

namespace Scada.Server.Tests.CommunicationStatus;

public sealed class CommunicationHealthTests
{
    private static readonly DateTime Start = new(2026, 12, 24, 1, 0, 0, DateTimeKind.Utc);
    private static readonly Guid Module = Guid.NewGuid();
    private static CommunicationFailure Refused => new(CommunicationFailure.ConnectionFailed, null);
    private static CommunicationFailure Silent => new(CommunicationFailure.Timeout, null);
    private static CommunicationFailure Exception02 => new(CommunicationFailure.ModbusException, 2);

    [Fact]
    public void UnknownUntilTheFirstRoundIsRecorded() => Assert.Null(new CommunicationHealth().Module(Module));

    [Fact]
    public void AllReadsSucceedingIsNormalAndRemembersTheLastSuccess()
    {
        CommunicationHealth health = new();

        health.Record(Module, [null, null], Start);

        ModuleHealth state = health.Module(Module)!;
        Assert.True(state.Normal);
        Assert.Null(state.Reason);
        Assert.Null(state.Since);
        Assert.Equal(Start, state.LastSuccessAt);
    }

    [Theory]
    [InlineData(CommunicationFailure.ConnectionFailed)]
    [InlineData(CommunicationFailure.Timeout)]
    public void EveryReadFailingTheSameWayReportsThatReason(string kind)
    {
        CommunicationHealth health = new();

        health.Record(Module, [new CommunicationFailure(kind, null), new CommunicationFailure(kind, null)], Start);

        ModuleHealth state = health.Module(Module)!;
        Assert.False(state.Normal);
        Assert.Equal(new CommunicationReason(kind, null, null, null), state.Reason);
        Assert.Equal(Start, state.Since);
        Assert.Null(state.LastSuccessAt);
    }

    [Fact]
    public void DeviceExceptionKeepsItsCode()
    {
        CommunicationHealth health = new();

        health.Record(Module, [Exception02], Start);

        Assert.Equal(new CommunicationReason(CommunicationFailure.ModbusException, 2, null, null), health.Module(Module)!.Reason);
    }

    [Fact]
    public void MixedFailuresReportTheMostSevereOne()
    {
        CommunicationHealth health = new();

        health.Record(Module, [Exception02, Silent, Refused], Start);

        Assert.Equal(CommunicationFailure.ConnectionFailed, health.Module(Module)!.Reason!.Kind);
        health.Record(Module, [Exception02, Silent], Start.AddSeconds(1));
        Assert.Equal(CommunicationFailure.Timeout, health.Module(Module)!.Reason!.Kind);
    }

    [Fact]
    public void SomeReadsFailingIsAPartialFailureWithCounts()
    {
        CommunicationHealth health = new();

        health.Record(Module, [null, Exception02, null, null], Start);

        ModuleHealth state = health.Module(Module)!;
        Assert.False(state.Normal);
        Assert.Equal(new CommunicationReason(CommunicationReason.PartialFailure, null, 1, 4), state.Reason);
        Assert.Equal(Start, state.LastSuccessAt);
    }

    [Fact]
    public void SinceKeepsTheStartOfTheOutageAndRecoveryClearsIt()
    {
        CommunicationHealth health = new();
        health.Record(Module, [null], Start);

        health.Record(Module, [Silent], Start.AddSeconds(1));
        health.Record(Module, [Refused], Start.AddSeconds(2));
        Assert.Equal(Start.AddSeconds(1), health.Module(Module)!.Since);
        Assert.Equal(Start, health.Module(Module)!.LastSuccessAt);

        health.Record(Module, [null], Start.AddSeconds(3));
        ModuleHealth recovered = health.Module(Module)!;
        Assert.True(recovered.Normal);
        Assert.Null(recovered.Reason);
        Assert.Null(recovered.Since);
        Assert.Equal(Start.AddSeconds(3), recovered.LastSuccessAt);
    }

    [Fact]
    public void ModulesWithNoReadsAreForgottenSoStateDoesNotLinger()
    {
        CommunicationHealth health = new();
        health.Record(Module, [Silent], Start);

        health.Forget([]);

        Assert.Null(health.Module(Module));
    }
}
