using System.ServiceProcess;
using Scada.Tray;

await VerifyAsync(ServiceControllerStatus.StartPending, false, TrayStatus.Starting, false);
await VerifyAsync(ServiceControllerStatus.ContinuePending, false, TrayStatus.Starting, false);
await VerifyAsync(ServiceControllerStatus.Running, true, TrayStatus.Ready, true);
await VerifyAsync(ServiceControllerStatus.Running, false, TrayStatus.Unavailable, true);
await VerifyAsync(ServiceControllerStatus.Stopped, true, TrayStatus.Unavailable, false);
await VerifyAsync(null, true, TrayStatus.Unavailable, false);
if (Enum.GetValues<TrayStatus>().Select(status => TrayApplication.Describe(status).Symbol.Handle).Distinct().Count() != 3)
{
    throw new InvalidOperationException("Each state must have a distinct notification icon.");
}
if (!TrayOptions.TryParse(["--web-url", "https://scada.invalid/"], out TrayOptions? options) || options is null
    || options.HealthUrl.AbsoluteUri != "https://scada.invalid/api/health"
    || options.CreateWebLaunch() is not { UseShellExecute: true, FileName: "https://scada.invalid/" })
{
    throw new InvalidOperationException("The configured web and health URLs do not match the tray behavior.");
}
Console.WriteLine("PASS: windows-deployment / notification-area starting, ready and unavailable");

static async Task VerifyAsync(ServiceControllerStatus? service, bool healthy, TrayStatus expected, bool expectedProbe)
{
    bool consulted = false;
    TrayStatus actual = await TrayHealth.ReadAsync(service, _ =>
    {
        consulted = true;
        return Task.FromResult(healthy);
    }, CancellationToken.None);
    if (actual != expected || consulted != expectedProbe)
    {
        throw new InvalidOperationException($"For Windows service state {service}, expected {expected} and probe={expectedProbe}; got {actual} and probe={consulted}.");
    }
}
