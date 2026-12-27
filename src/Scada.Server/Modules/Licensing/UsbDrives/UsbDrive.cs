using System.Security.Cryptography;
using System.Text;

namespace Scada.Server.Modules.Licensing.UsbDrives;

/// <summary>插著的 USB 隨身碟；沒有自身序號、不能用來授權時 Id 為 null。</summary>
internal sealed record UsbDrive(string? Id, string Name)
{
    /// <summary>由 Windows 裝置識別碼（USB\VID_xxxx&amp;PID_xxxx\序號）取得廠商、產品與序號的雜湊，格式化後不變。</summary>
    public static UsbDrive FromInstance(string instance, string name)
    {
        string[] parts = instance.ToUpperInvariant().Split('\\');
        // 第二個字元為 & 的是 Windows 依插孔編的識別碼，換插孔就會改變
        bool hasSerial = parts is [_, _, { Length: > 1 } serial] && serial[1] != '&';
        return new(hasSerial
            ? Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"scada-usb-v1:{parts[1]}\\{parts[2]}")))
            : null, name);
    }
}

/// <summary>目前插著的 USB 隨身碟與其中的授權檔。</summary>
internal interface IUsbDrives
{
    IReadOnlyList<UsbDrive> Connected();

    /// <summary>各磁碟根目錄的授權檔內容。</summary>
    IReadOnlyList<string> LicenseFiles();
}
