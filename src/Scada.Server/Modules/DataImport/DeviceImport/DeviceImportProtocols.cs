using Scada.Server.Database;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Communication.Modbus;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>依通訊協定取得匯入時要用的作法。</summary>
internal sealed class DeviceImportProtocols(ScadaDbContext database, ModbusConfigurationService modbus, ModbusAddressService addresses,
    BacnetConfigurationService bacnet, BacnetObjectService bacnetObjects)
{
    public DeviceImportProtocol For(bool isBacnet) => isBacnet
        ? new BacnetImportProtocol(database, bacnet, bacnetObjects)
        : new ModbusImportProtocol(database, modbus, addresses);
}
