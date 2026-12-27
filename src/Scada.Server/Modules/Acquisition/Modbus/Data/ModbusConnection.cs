using Scada.Server.Modules.Acquisition.Sampling;

namespace Scada.Server.Modules.Acquisition.Modbus;

internal sealed record ModbusConnection(
    Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
    int? BaudRate, int? DataBits, string? Parity, int? StopBits, int TimeoutMs = 1000, int Retries = 1,
    bool Enabled = true)
{
    public const int DefaultRetryAfterSeconds = 10;
    public const int LongestRetryAfterSeconds = 3600;
    public const int LongestRequestPauseMs = 5000;

    /// <summary>每輪讀完後休息多久再讀下一輪；0 為立即再讀。</summary>
    public int RoundPauseMs { get; init; } = RoundPause.DefaultFor(Transport);

    /// <summary>同線還有其他設備正常時，斷線的設備隔多久再試（秒）。</summary>
    public int RetryAfterSeconds { get; init; } = DefaultRetryAfterSeconds;

    /// <summary>前一次詢問結束到下一次詢問之間至少隔多久（毫秒）；0 為不等待。</summary>
    public int RequestPauseMs { get; init; }
}
