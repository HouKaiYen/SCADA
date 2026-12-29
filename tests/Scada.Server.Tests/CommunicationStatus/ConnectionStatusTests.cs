using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;

namespace Scada.Server.Tests.CommunicationStatus;

public sealed class ConnectionStatusTests
{
    private static readonly DateTime Start = new(2026, 12, 24, 1, 0, 0, DateTimeKind.Utc);
    private static readonly ModbusConnection Link = new(Guid.NewGuid(), "tcp", "10.0.0.1", 502, null, null, null, null, null);

    private static CommunicationStatusService.ModuleStatus Module(string state, string? kind = null, int minutes = 0) =>
        new(Guid.NewGuid(), "模組", 1, true, state, kind is null ? null : new CommunicationReason(kind, null, null, null),
            state == "abnormal" ? Start.AddMinutes(minutes) : null, Start);

    [Fact]
    public void DisabledConnectionIsDisabledWhateverItsModulesReport()
    {
        CommunicationStatusService.ConnectionStatus status = CommunicationStatusService.ConnectionOf(Link with { Enabled = false }, [Module("abnormal", "timeout")]);

        Assert.Equal("disabled", status.State);
        Assert.Null(status.Reason);
    }

    [Fact]
    public void ModulesFailingTheSameConnectionWayPromoteTheReasonAndKeepTheEarliestStart()
    {
        CommunicationStatusService.ConnectionStatus status = CommunicationStatusService.ConnectionOf(Link,
            [Module("abnormal", CommunicationFailure.Timeout, 5), Module("abnormal", CommunicationFailure.Timeout, 2), Module("normal")]);

        Assert.Equal("abnormal", status.State);
        Assert.Equal(CommunicationFailure.Timeout, status.Reason?.Kind);
        Assert.Equal(Start.AddMinutes(2), status.Since);
        Assert.Equal(2, status.AbnormalModules);
    }

    [Theory]
    [InlineData(CommunicationFailure.ConnectionFailed, CommunicationFailure.Timeout)]
    [InlineData(CommunicationFailure.ModbusException, CommunicationFailure.ModbusException)]
    public void DifferentOrDeviceLevelReasonsLeaveTheConnectionWithoutASingleReason(string first, string second)
    {
        CommunicationStatusService.ConnectionStatus status = CommunicationStatusService.ConnectionOf(Link, [Module("abnormal", first), Module("abnormal", second)]);

        Assert.Equal("abnormal", status.State);
        Assert.Null(status.Reason);
        Assert.Equal(2, status.AbnormalModules);
    }

    [Fact]
    public void HealthyAndEmptyConnections()
    {
        Assert.Equal("normal", CommunicationStatusService.ConnectionOf(Link, [Module("normal"), Module("disabled")]).State);
        Assert.Equal("unknown", CommunicationStatusService.ConnectionOf(Link, [Module("unknown")]).State);
        CommunicationStatusService.ConnectionStatus empty = CommunicationStatusService.ConnectionOf(Link, []);
        Assert.Equal("unknown", empty.State);
        Assert.Null(empty.LastSuccessAt);
    }
}
