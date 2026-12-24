namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed record ModbusConnection(
    Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
    int? BaudRate, int? DataBits, string? Parity, int? StopBits, int TimeoutMs = 1000, int Retries = 1,
    bool Enabled = true);
