namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed record ModbusPoint(Guid PointId, string Area, int Address);
