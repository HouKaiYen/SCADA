using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace Scada.Server.Modules.Licensing;

internal sealed class HostIdentity : IHostIdentity
{
    public string GetHostId()
    {
        string? identifier;
        if (OperatingSystem.IsWindows())
        {
            using RegistryKey hive = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using RegistryKey? key = hive.OpenSubKey(@"SOFTWARE\Microsoft\Cryptography");
            identifier = key?.GetValue("MachineGuid") as string;
        }
        else
        {
            identifier = File.Exists("/etc/machine-id") ? File.ReadAllText("/etc/machine-id") : null;
        }

        if (string.IsNullOrWhiteSpace(identifier))
        {
            throw new InvalidOperationException("A stable SCADA host identity could not be read.");
        }

        string canonical = "scada-license-v1:" + identifier.Trim().ToLowerInvariant();
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }
}
