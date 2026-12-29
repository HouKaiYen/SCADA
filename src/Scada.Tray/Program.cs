namespace Scada.Tray;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (!TrayOptions.TryParse(args, out TrayOptions? options) || options is null)
        {
            MessageBox.Show("請提供有效的 HTTPS 或本機 HTTP 網址。用法：[--open] [--at-logon] [--web-url <網址>] [--health-url <網址>]",
                "SCADA", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        if (options.AtLogon && TrayStartup.ExitsAtLogon(new WindowsServiceControl().Read(), TrayStartup.SettingPath))
        {
            return;
        }

        using SingleInstance instance = new("Scada.Tray");
        if (!instance.IsFirst)
        {
            if (options.Open)
            {
                instance.SignalOpen();
            }
            return;
        }

        using TrayApplication tray = new(options);
        using IDisposable listening = instance.Listen(tray.RequestOpen);
        Application.Run(tray);
    }
}
