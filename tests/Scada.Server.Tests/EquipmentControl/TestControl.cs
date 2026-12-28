using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.EquipmentControl.Permissions;
using Scada.Server.Modules.EquipmentControl.Writing;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>以與正式環境相同的三種寫入組成控制服務；指定 writer 時改用它代替設備。</summary>
internal static class TestControl
{
    public static EquipmentControlService Create(IServiceScopeFactory scopes, IConfiguration configuration,
        SimulatedPointDriver driver, ModbusDriver modbus, TestRunPermit permit, ILogger<EquipmentControlService>? logger = null,
        IPointControlWriter? writer = null)
    {
        TimeProvider clock = TimeProvider.System;
        ManualControlAuthorization authorization = new(configuration);
        SimulatedControlWriter simulated = new(configuration, authorization, driver);
        CurrentReadings readings = new();
        IPointControlWriter[] writers = writer is null
            ? [simulated, new ModbusControlWriter(modbus, readings), new BacnetControlWriter(new BacnetDriver(clock), readings)]
            : [writer];
        FeedbackConfirmation confirmation = new(scopes, clock, NullLogger<FeedbackConfirmation>.Instance);
        ControlLanes lanes = new(scopes, authorization, writers, confirmation, clock, permit, NullLogger<ControlLanes>.Instance);
        return new(scopes, simulated, lanes, clock, logger ?? NullLogger<EquipmentControlService>.Instance);
    }
}
