namespace Scada.Tray;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (!TrayOptions.TryParse(args, out TrayOptions? options) || options is null)
        {
            MessageBox.Show("請提供有效的 HTTPS 或本機 HTTP 網址。用法：--web-url <網址> [--health-url <網址>]",
                "SCADA", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        using Mutex instance = new(true, @"Local\Scada.Tray", out bool acquired);
        if (acquired)
        {
            using TrayApplication tray = new(options);
            Application.Run(tray);
        }
    }
}
