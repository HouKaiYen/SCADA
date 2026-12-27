using Scada.Server.Modules.Licensing.LicenseFiles;

#if DEBUG
namespace Scada.Server.Modules.Licensing.UsbDrives;

/// <summary>自動化測試用：以資料夾代替隨身碟，每個子資料夾是一支，名稱為「廠商產品,序號」。正式版本不含此類別。</summary>
internal sealed class FolderUsbDrives(string root) : IUsbDrives
{
    public IReadOnlyList<UsbDrive> Connected() => [.. Directory.GetDirectories(root)
        .Select(folder => Path.GetFileName(folder))
        .Select(name => UsbDrive.FromInstance($@"USB\{name.Replace(',', '\\')}", name))];

    public IReadOnlyList<string> LicenseFiles() => LicenseFile.ReadAll(Directory.GetDirectories(root));
}
#endif
