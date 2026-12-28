using System.Text.RegularExpressions;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>連線與通訊模組的填寫規則，以及重複時的回覆。</summary>
internal static partial class ModbusConfigurationRules
{
    private const int MaxNameLength = 64;

    [GeneratedRegex("^COM[1-9]\\d*$")]
    private static partial Regex SerialPortPattern();

    public static (ModbusConnection? Connection, ValidationFailure Failure) Validate(
        ModbusConnectionInput input, Guid id, ModbusConnection? original)
    {
        ValidationFailure failure = new();
        string transport = input.Transport?.Trim() ?? "";
        if (transport is not ("tcp" or "rtu"))
        {
            failure.Add("transport", "通訊類型須為 tcp 或 rtu");
        }
        else if (original is not null && original.Transport != transport)
        {
            failure.Add("transport", "建立後不可變更通訊類型");
        }

        int timeout = input.TimeoutMs ?? 1000;
        int retries = input.Retries ?? 1;
        if (timeout is < 100 or > 10000)
        {
            failure.Add("timeoutMs", "逾時須為 100–10000 毫秒的整數");
        }

        if (retries is < 0 or > 5)
        {
            failure.Add("retries", "重試須為 0–5 次");
        }

        int pause = RoundPause.Validate(input.RoundPauseMs, original?.RoundPauseMs ?? RoundPause.DefaultFor(transport), failure);
        // 沒有送出的欄位保留原設定
        int retryAfter = input.RetryAfterSeconds ?? original?.RetryAfterSeconds ?? ModbusConnection.DefaultRetryAfterSeconds;
        if (retryAfter is < 1 or > ModbusConnection.LongestRetryAfterSeconds)
        {
            failure.Add("retryAfterSeconds", $"斷線後多久再試須為 1–{ModbusConnection.LongestRetryAfterSeconds} 秒的整數");
        }

        int requestPause = input.RequestPauseMs ?? original?.RequestPauseMs ?? 0;
        if (requestPause is < 0 or > ModbusConnection.LongestRequestPauseMs)
        {
            failure.Add("requestPauseMs", $"每次詢問間隔須為 0–{ModbusConnection.LongestRequestPauseMs} 毫秒的整數");
        }

        string? host = null;
        string? serial = null;
        string? parity = null;
        if (transport == "tcp")
        {
            host = input.Host?.Trim().ToLowerInvariant() ?? "";
            if (host.Length == 0)
            {
                failure.Add("host", "IP 不可空白");
            }

            if (input.Port is not (>= 1 and <= 65535))
            {
                failure.Add("port", "連接埠須為 1–65535 的整數");
            }
        }
        else if (transport == "rtu")
        {
            serial = input.SerialPort?.Trim().ToUpperInvariant() ?? "";
            if (!SerialPortPattern().IsMatch(serial))
            {
                failure.Add("serialPort", "序列埠須為 COM1、COM2 這類格式");
            }

            if (input.BaudRate is not > 0)
            {
                failure.Add("baudRate", "鮑率須為正整數");
            }

            if ((input.DataBits ?? 8) != 8)
            {
                failure.Add("dataBits", "資料位元須為 8");
            }

            parity = input.Parity?.Trim().ToLowerInvariant();
            if (parity is not ("none" or "even" or "odd"))
            {
                failure.Add("parity", "同位元須為 none、even 或 odd");
            }

            if (input.StopBits is not (1 or 2))
            {
                failure.Add("stopBits", "停止位元須為 1 或 2");
            }
        }

        if (failure.HasErrors)
        {
            return (null, failure);
        }

        ModbusConnection connection = transport == "tcp"
            ? new(id, "tcp", host, input.Port, null, null, null, null, null, timeout, retries)
            : new(id, "rtu", null, null, serial, input.BaudRate, 8, parity, input.StopBits, timeout, retries);
        return (connection with
        {
            RoundPauseMs = pause,
            RetryAfterSeconds = retryAfter,
            RequestPauseMs = requestPause
        }, failure);
    }

    public static ValidationFailure ValidateModule(ModbusModuleInput input, string transport)
    {
        ValidationFailure failure = new();
        string name = input.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            failure.Add("name", "模組名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            failure.Add("name", $"模組名稱不可超過 {MaxNameLength} 字");
        }

        (int low, int high) = transport == "tcp" ? (0, 255) : (1, 247);
        if (input.UnitId is not int unit || unit < low || unit > high)
        {
            failure.Add("unitId", $"Unit ID 須為 {low}–{high} 的整數");
        }

        if (input.RegisterBlock is < 1 or > ModbusDevice.MaxRegisterBlock)
        {
            failure.Add("registerBlock", $"暫存器區塊大小須為 1–{ModbusDevice.MaxRegisterBlock}");
        }

        if (input.CoilBlock is < 1 or > ModbusDevice.MaxCoilBlock)
        {
            failure.Add("coilBlock", $"線圈區塊大小須為 1–{ModbusDevice.MaxCoilBlock}");
        }

        if (input.TemplateName?.Length > ModbusDevice.TemplateNameLength)
        {
            failure.Add("templateName", $"設備設定檔名稱不可超過 {ModbusDevice.TemplateNameLength} 字");
        }

        return failure;
    }

    public static OperationResult IdTaken() =>
        OperationResult.ConflictBecause("duplicateId", "識別碼已被使用");

    public static OperationResult Duplicate(ModbusConnection connection) =>
        OperationResult.ConflictBecause("duplicateConnection", connection.Transport == "tcp"
            ? $"{connection.Host}:{connection.Port} 已被其他連線使用"
            : $"{connection.SerialPort} 已被其他連線使用");
}
