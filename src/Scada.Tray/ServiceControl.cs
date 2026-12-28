using System.ComponentModel;
using System.Runtime.InteropServices;
using System.ServiceProcess;

namespace Scada.Tray;

internal interface IServiceControl
{
    ServiceSnapshot Read();
    void Start();
    void Stop();
}

/// <summary>以一般使用者權限查詢 SCADA Windows 服務。</summary>
internal sealed class WindowsServiceControl : IServiceControl
{
    private const string Name = "SCADA";
    private const int ScManagerConnect = 0x0001;
    private const int ServiceQueryStatus = 0x0004;
    private const int NeverStarted = 1077;

    public ServiceSnapshot Read()
    {
        try
        {
            using ServiceController service = new(Name);
            ServiceControllerStatus status = service.Status;
            return new(status, status == ServiceControllerStatus.Stopped ? ReadExitCode() : 0);
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception)
        {
            return new(null);
        }
    }

    public void Start()
    {
        using ServiceController service = new(Name);
        service.Start();
    }

    public void Stop()
    {
        // 不列舉相依服務：圖示使用者只有查詢、啟動與停止權限
        using ServiceController service = new(Name);
        service.Stop(stopDependentServices: false);
    }

    // ServiceController 不提供結束代碼，用來區分正常停止與異常停止
    private static int ReadExitCode()
    {
        nint manager = OpenSCManager(null, null, ScManagerConnect);
        nint service = manager == 0 ? 0 : OpenService(manager, Name, ServiceQueryStatus);
        try
        {
            if (service == 0 || !QueryServiceStatus(service, out NativeStatus status))
            {
                return 0;
            }
            return status.Win32ExitCode == NeverStarted ? 0 : status.Win32ExitCode;
        }
        finally
        {
            if (service != 0)
            {
                CloseServiceHandle(service);
            }
            if (manager != 0)
            {
                CloseServiceHandle(manager);
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeStatus
    {
        public int ServiceType;
        public int CurrentState;
        public int ControlsAccepted;
        public int Win32ExitCode;
        public int ServiceSpecificExitCode;
        public int CheckPoint;
        public int WaitHint;
    }

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "OpenSCManagerW")]
    private static extern nint OpenSCManager(string? machine, string? database, int access);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "OpenServiceW")]
    private static extern nint OpenService(nint manager, string name, int access);

    [DllImport("advapi32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool QueryServiceStatus(nint service, out NativeStatus status);

    [DllImport("advapi32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseServiceHandle(nint handle);
}
