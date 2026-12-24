namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed record ModbusDevice(Guid DeviceId, Guid ConnectionId, string Transport, int UnitId, bool Enabled = true);
