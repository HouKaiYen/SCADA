
namespace Scada.Server.Modules.Communication.Modbus;

internal sealed record ModbusConnectionInput(
    Guid? Id, string? Transport, string? Host, int? Port, string? SerialPort, int? BaudRate, int? DataBits,
    string? Parity, int? StopBits, int? TimeoutMs, int? Retries, int? RoundPauseMs = null,
    int? RetryAfterSeconds = null, int? RequestPauseMs = null);

/// <summary>TemplateName 為建立時選用的設備設定檔型號，只在新增時寫入。</summary>
internal sealed record ModbusModuleInput(string? Name, int? UnitId, Guid? Id = null, int? RegisterBlock = null,
    int? CoilBlock = null, string? TemplateName = null);

internal sealed record ModbusAddressRowInput(string? Address, string? Note, Guid? Id = null);

internal sealed record ModbusAddressInput(string? From, string? To, string? Note, ModbusAddressRowInput[]? Rows);

internal sealed record ModbusAddressNoteInput(string? Note);
