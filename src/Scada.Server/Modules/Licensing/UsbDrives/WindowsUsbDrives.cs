using Scada.Server.Modules.Licensing.LicenseFiles;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace Scada.Server.Modules.Licensing.UsbDrives;

/// <summary>由 Windows 裝置清單讀取目前插著、以 USB 儲存驅動程式運作的裝置；不需要系統管理員權限。</summary>
[SupportedOSPlatform("windows")]
internal sealed class WindowsUsbDrives : IUsbDrives
{
    private const uint FilterService = 0x2;
    private const uint FilterPresent = 0x100;
    private const uint DeviceDescription = 0x1;
    private const uint FriendlyName = 0xD;
    private const int MaxName = 512;
    private static readonly string[] StorageServices = ["USBSTOR", "UASPStor"];

    public IReadOnlyList<UsbDrive> Connected() => [.. StorageServices.SelectMany(Instances)
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .Select(instance => UsbDrive.FromInstance(instance, NameOf(instance)))];

    public IReadOnlyList<string> LicenseFiles() => LicenseFile.ReadAll(DriveInfo.GetDrives()
        .Where(drive => drive.DriveType is DriveType.Removable or DriveType.Fixed)
        .Select(drive => drive.RootDirectory.FullName));

    private static string[] Instances(string service)
    {
        if (CM_Get_Device_ID_List_SizeW(out uint length, service, FilterService | FilterPresent) != 0 || length <= 1)
        {
            return [];
        }

        char[] buffer = new char[length];
        return CM_Get_Device_ID_ListW(service, buffer, length, FilterService | FilterPresent) == 0
            ? new string(buffer).Split('\0', StringSplitOptions.RemoveEmptyEntries)
            : [];
    }

    /// <summary>磁碟本身的名稱（例如 SanDisk Ultra USB Device），讀不到時用 USB 裝置的說明。</summary>
    private static string NameOf(string instance)
    {
        const string Unknown = "USB 隨身碟";
        if (CM_Locate_DevNodeW(out uint device, instance, 0) != 0)
        {
            return Unknown;
        }

        string? disk = CM_Get_Child(out uint child, device, 0) == 0 ? Property(child, FriendlyName) : null;
        return disk ?? Property(device, DeviceDescription) ?? Unknown;
    }

    private static string? Property(uint device, uint property)
    {
        char[] buffer = new char[MaxName];
        uint bytes = MaxName * sizeof(char);
        return CM_Get_DevNode_Registry_PropertyW(device, property, 0, buffer, ref bytes, 0) == 0
            ? new string(buffer, 0, (int)bytes / sizeof(char)).TrimEnd('\0')
            : null;
    }

#pragma warning disable SYSLIB1054 // 只有五個簡單呼叫，不為此開放 unsafe
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CM_Get_Device_ID_List_SizeW(out uint length, string filter, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CM_Get_Device_ID_ListW(string filter, [Out] char[] buffer, uint length, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CM_Locate_DevNodeW(out uint device, string instance, uint flags);

    [DllImport("cfgmgr32.dll", ExactSpelling = true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CM_Get_Child(out uint child, uint device, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CM_Get_DevNode_Registry_PropertyW(uint device, uint property, nint type,
        [Out] char[] buffer, ref uint length, uint flags);
#pragma warning restore SYSLIB1054
}
