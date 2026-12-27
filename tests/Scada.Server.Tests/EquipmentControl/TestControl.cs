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
using Scada.Server.Tests.Licensing;

namespace Scada.Server.Tests.EquipmentControl;

/// <summary>以與正式環境相同的三種寫入組成控制服務。</summary>
internal static class TestControl
{
    public static EquipmentControlService Create(IServiceScopeFactory scopes, IConfiguration configuration,
        SimulatedPointDriver driver, ModbusDriver modbus, TestRunPermit permit, ILogger<EquipmentControlService>? logger = null)
    {
        TimeProvider clock = TimeProvider.System;
        ManualControlAuthorization authorization = new(configuration);
        SimulatedControl simulated = new(configuration, authorization, driver, clock);
        FeedbackConfirmation confirmation = new(clock);
        return new(scopes, authorization, simulated,
            [simulated, new ModbusControlWriter(modbus, confirmation, clock),
                new BacnetControlWriter(new BacnetDriver(clock), confirmation, clock)],
            clock, permit, logger ?? NullLogger<EquipmentControlService>.Instance);
    }
}
