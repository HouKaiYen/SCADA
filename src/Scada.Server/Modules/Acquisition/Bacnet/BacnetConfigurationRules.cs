using System.Net;
using System.Net.Sockets;
using Scada.Server.Modules.Acquisition.Sampling;

namespace Scada.Server.Modules.Acquisition.Bacnet;

/// <summary>BACnet/IP 設備與物件的填寫規則。</summary>
internal static class BacnetConfigurationRules
{
    private const int DefaultPort = 47808;
    private const int MaxBatch = 500;
    private const int MaxNameLength = 64;
    public const int MaxNoteLength = 200;

    public static (BacnetDevice? Settings, ValidationFailure Failure) Validate(Guid id,
        BacnetConfigurationService.DeviceInput input,
        BacnetDevice? original = null)
    {
        ValidationFailure failure = new();
        string name = input.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            failure.Add("name", "設備名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            failure.Add("name", $"設備名稱不可超過 {MaxNameLength} 字");
        }

        string host = input.Host?.Trim() ?? "";
        // IPAddress 會接受 10.1 這類簡寫，須與原文一致才是完整的四段位址
        if (!IPAddress.TryParse(host, out IPAddress? address) || address.AddressFamily != AddressFamily.InterNetwork
            || address.ToString() != host)
        {
            failure.Add("host", "IP 須為 192.168.1.10 這類格式");
        }

        int port = input.Port ?? DefaultPort;
        if (port is < 1 or > 65535)
        {
            failure.Add("port", "連接埠須為 1–65535 的整數");
        }

        int pause = RoundPause.Validate(input.RoundPauseMs, original?.RoundPauseMs ?? RoundPause.Network, failure);
        return failure.HasErrors ? (null, failure) : (new BacnetDevice(id, address!, port) { RoundPauseMs = pause }, failure);
    }

    public static ValidationFailure Validate(BacnetConfigurationService.ObjectInput[] objects)
    {
        ValidationFailure failure = new();
        if (objects.Length is 0 or > MaxBatch)
        {
            failure.Add("objects", $"單次須為 1–{MaxBatch} 個物件");
            return failure;
        }

        for (int index = 0; index < objects.Length; index++)
        {
            BacnetConfigurationService.ObjectInput? item = objects[index];
            if (BacnetObjects.ByArea(item?.Type) is null)
            {
                failure.Add($"objects[{index}].type", "不支援的物件類型");
            }
            else if (item!.Instance is not (>= 0 and <= BacnetObjects.MaxInstance))
            {
                failure.Add($"objects[{index}].instance", $"物件編號須為 0–{BacnetObjects.MaxInstance} 的整數");
            }
            else if (NoteOf(item.Note)?.Length > MaxNoteLength)
            {
                failure.Add($"objects[{index}].note", $"備註不可超過 {MaxNoteLength} 字");
            }
        }

        return failure;
    }

    public static OperationResult IdTaken() => OperationResult.ConflictBecause("duplicateId", "識別碼已被使用");

    public static Guid Chosen(Guid? id) => id is { } chosen && chosen != Guid.Empty ? chosen : Guid.NewGuid();

    public static string? NoteOf(string? note) => string.IsNullOrWhiteSpace(note) ? null : note.Trim();
}
