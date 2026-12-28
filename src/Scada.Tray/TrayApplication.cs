using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;

namespace Scada.Tray;

internal sealed class TrayApplication : ApplicationContext
{
    private readonly TrayOptions options;
    private readonly NotifyIcon icon;
    private readonly ContextMenuStrip menu = new() { ShowImageMargin = false };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 2000 };
    private readonly CancellationTokenSource lifetime = new();
    private readonly WindowsServiceControl service = new();
    private readonly TrayHealth health = new(TimeProvider.System);
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false })
    {
        Timeout = TimeSpan.FromSeconds(2),
    };

    public TrayApplication(TrayOptions options)
    {
        this.options = options;
        icon = new NotifyIcon { ContextMenuStrip = menu };
        icon.DoubleClick += (_, _) => OpenWeb();
        Show(new TrayReading(TrayState.Starting, null, true));
        icon.Visible = true;
        timer.Tick += async (_, _) => await UpdateAsync();
        timer.Start();
    }

    private async Task UpdateAsync()
    {
        timer.Stop();
        CancellationToken cancellationToken = lifetime.Token;
        try
        {
            TrayReading reading = await health.ReadAsync(service.Read(), ProbeAsync, ReadHostAsync, cancellationToken);
            if (!cancellationToken.IsCancellationRequested)
            {
                Show(reading);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
        finally
        {
            if (!cancellationToken.IsCancellationRequested)
            {
                timer.Start();
            }
        }
    }

    private async Task<bool> ProbeAsync(CancellationToken cancellationToken) =>
        (await GetAsync<HealthResponse>(options.HealthUrl, cancellationToken))?.Database == "ready";

    private async Task<HostStatus?> ReadHostAsync(CancellationToken cancellationToken)
    {
        HostStatus? host = await GetAsync<HostStatus>(options.HostStatusUrl, cancellationToken);
        return host is { InternalAddresses: not null, License: not null } ? host : null;
    }

    private async Task<T?> GetAsync<T>(Uri url, CancellationToken cancellationToken) where T : class
    {
        try
        {
            using HttpResponseMessage response = await http.GetAsync(url, cancellationToken);
            return response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<T>(cancellationToken) : null;
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException
            || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return null;
        }
    }

    private void Show(TrayReading reading)
    {
        icon.Text = TrayMenu.Tooltip(reading.State);
        icon.Icon = Symbol(reading.State);
        if (menu.Visible)
        {
            return;
        }

        ToolStripItem[] old = [.. menu.Items.Cast<ToolStripItem>()];
        menu.Items.Clear();
        foreach (ToolStripItem item in old)
        {
            item.Dispose();
        }
        foreach (string line in TrayMenu.Info(reading))
        {
            menu.Items.Add(new ToolStripMenuItem(line) { Enabled = false });
        }
        menu.Items.Add(new ToolStripSeparator());
        foreach (TrayMenuItem item in TrayMenu.Commands(reading))
        {
            menu.Items.Add(new ToolStripMenuItem(item.Text, null, (_, _) => Execute(item.Command)) { Enabled = item.Enabled });
        }
    }

    internal static Icon Symbol(TrayState state) => state switch
    {
        TrayState.Ready => SystemIcons.Information,
        TrayState.Starting => SystemIcons.Warning,
        TrayState.Stopped => SystemIcons.Application,
        _ => SystemIcons.Error,
    };

    private void Execute(TrayCommand command)
    {
        if (command == TrayCommand.Open)
        {
            OpenWeb();
        }
    }

    private void OpenWeb()
    {
        try
        {
            using Process? browser = Process.Start(options.CreateWebLaunch());
        }
        catch (Exception error) when (error is Win32Exception or InvalidOperationException)
        {
            MessageBox.Show("無法開啟預設瀏覽器。", "SCADA", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            lifetime.Cancel();
            timer.Dispose();
            icon.Dispose();
            menu.Dispose();
            http.Dispose();
            lifetime.Dispose();
        }
        base.Dispose(disposing);
    }

    private sealed record HealthResponse(string Database);
}
