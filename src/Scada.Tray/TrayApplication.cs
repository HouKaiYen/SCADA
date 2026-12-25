using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.ServiceProcess;
using System.Text.Json;

namespace Scada.Tray;

internal sealed class TrayApplication : ApplicationContext
{
    private readonly TrayOptions options;
    private readonly NotifyIcon icon;
    private readonly ContextMenuStrip menu = new();
    private readonly ToolStripMenuItem state = new() { Enabled = false };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 2000 };
    private readonly CancellationTokenSource lifetime = new();
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false })
    {
        Timeout = TimeSpan.FromSeconds(2),
    };

    public TrayApplication(TrayOptions options)
    {
        this.options = options;
        menu.Items.Add(state);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("開啟 SCADA", null, (_, _) => OpenWeb());
        menu.Items.Add("結束通知區程式", null, (_, _) => ExitThread());
        icon = new NotifyIcon { ContextMenuStrip = menu };
        icon.DoubleClick += (_, _) => OpenWeb();
        Show(TrayStatus.Starting);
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
            TrayStatus status = await TrayHealth.ReadAsync(ReadService(), ProbeAsync, cancellationToken);
            if (!cancellationToken.IsCancellationRequested)
            {
                Show(status);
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

    private static ServiceControllerStatus? ReadService()
    {
        try
        {
            using ServiceController service = new("SCADA");
            return service.Status;
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception)
        {
            return null;
        }
    }

    private async Task<bool> ProbeAsync(CancellationToken cancellationToken)
    {
        try
        {
            using HttpResponseMessage response = await http.GetAsync(options.HealthUrl, cancellationToken);
            HealthResponse? document = response.IsSuccessStatusCode
                ? await response.Content.ReadFromJsonAsync<HealthResponse>(cancellationToken) : null;
            return document?.Database == "ready";
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException
            || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return false;
        }
    }

    private void Show(TrayStatus status)
    {
        (string label, Icon symbol) = Describe(status);
        state.Text = label;
        icon.Text = $"SCADA · {label}";
        icon.Icon = symbol;
    }

    internal static (string Label, Icon Symbol) Describe(TrayStatus status) => status switch
    {
        TrayStatus.Starting => ("啟動中", SystemIcons.Warning),
        TrayStatus.Ready => ("正常運行", SystemIcons.Information),
        _ => ("服務異常或未啟動", SystemIcons.Error),
    };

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
