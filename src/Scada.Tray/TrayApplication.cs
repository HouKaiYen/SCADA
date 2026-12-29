using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;

namespace Scada.Tray;

internal sealed class TrayApplication : ApplicationContext
{
    private static readonly string TrayVersion = TrayMenu.ReadVersion(typeof(TrayApplication).Assembly);
    private readonly TrayOptions options;
    private readonly NotifyIcon icon;
    private readonly TrayIcons icons = new();
    private readonly ContextMenuStrip menu = new() { ShowImageMargin = false };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 2000 };
    private readonly CancellationTokenSource lifetime = new();
    private readonly WindowsServiceControl service = new();
    private readonly TrayHealth health = new(TimeProvider.System);
    private readonly TrayOperations operations;
    private readonly PendingOpen pendingOpen = new();
    private readonly SynchronizationContext ui;
    private bool confirming;
    private bool disposed;
    private readonly HttpClient http = new(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false })
    {
        Timeout = TimeSpan.FromSeconds(2),
    };

    public TrayApplication(TrayOptions options)
    {
        this.options = options;
        operations = new TrayOperations(service, Task.Delay);
        ui = SynchronizationContext.Current!;
        if (options.Open)
        {
            pendingOpen.Request();
        }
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
                if (operations.Starting && reading.State is TrayState.Stopped or TrayState.Failed)
                {
                    reading = new(TrayState.Starting, null, true);
                }
                Show(reading);
                ContinueOpen(reading);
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

    /// <summary>另一個執行個體要求開啟網頁；由背景執行緒呼叫。</summary>
    public void RequestOpen() => ui.Post(_ => pendingOpen.Request(), null);

    private async void ContinueOpen(TrayReading reading)
    {
        switch (pendingOpen.Next(reading, operations.Busy || confirming))
        {
            case OpenStep.Open:
                OpenWeb();
                break;
            case OpenStep.Fail:
                MessageBox.Show("SCADA 服務異常，無法開啟網頁。", "SCADA", MessageBoxButtons.OK, MessageBoxIcon.Error);
                break;
            case OpenStep.Start:
                CancellationToken cancellationToken = lifetime.Token;
                try
                {
                    OperationResult result = await operations.StartAsync(cancellationToken);
                    if (!result.Succeeded)
                    {
                        pendingOpen.Cancel();
                        Report(result);
                    }
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                }
                break;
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
        icon.Icon = icons[reading.State];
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
        foreach (string line in TrayMenu.Info(reading, TrayVersion))
        {
            menu.Items.Add(new ToolStripMenuItem(line) { Enabled = false });
        }
        menu.Items.Add(new ToolStripSeparator());
        foreach (TrayMenuItem item in TrayMenu.Commands(reading))
        {
            menu.Items.Add(new ToolStripMenuItem(item.Text, null, (_, _) => Execute(item.Command)) { Enabled = item.Enabled });
        }
    }

    private async void Execute(TrayCommand command)
    {
        if (command == TrayCommand.Open)
        {
            OpenWeb();
            return;
        }
        if (confirming || operations.Busy)
        {
            return;
        }

        CancellationToken cancellationToken = lifetime.Token;
        try
        {
            switch (command)
            {
                case TrayCommand.Start:
                    Report(await operations.StartAsync(cancellationToken));
                    break;
                case TrayCommand.Restart when Confirm("重新啟動 SCADA？",
                    "約需 10 秒，期間監控、警報、控制、排程與連動會暫停，完成後自動恢復。", "重新啟動"):
                    Report(await operations.RestartAsync(cancellationToken));
                    break;
                case TrayCommand.Quit when Confirm("結束 SCADA？",
                    "結束後監控、警報、控制、排程與連動都會停止，所有電腦都無法開啟 SCADA。\n\n"
                    + "右下角圖示也會消失，之後要從桌面或開始功能表的「SCADA」捷徑啟動。", "結束 SCADA"):
                    OperationResult stopped = await operations.StopAsync(cancellationToken);
                    if (stopped.Succeeded)
                    {
                        ExitThread();
                    }
                    Report(stopped);
                    break;
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
    }

    private bool Confirm(string heading, string text, string action)
    {
        TaskDialogButton proceed = new(action);
        confirming = true;
        try
        {
            return TaskDialog.ShowDialog(new TaskDialogPage
            {
                Caption = "SCADA",
                Heading = heading,
                Text = text,
                Icon = TaskDialogIcon.Warning,
                Buttons = { proceed, TaskDialogButton.Cancel },
                DefaultButton = TaskDialogButton.Cancel,
                AllowCancel = true,
            }) == proceed;
        }
        finally
        {
            confirming = false;
        }
    }

    private static void Report(OperationResult result)
    {
        if (result.Error is not null)
        {
            MessageBox.Show(result.Error, "SCADA", MessageBoxButtons.OK, MessageBoxIcon.Error);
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
        // 訊息迴圈結束時與 Program 的 using 會各釋放一次
        if (disposing && !disposed)
        {
            disposed = true;
            lifetime.Cancel();
            timer.Dispose();
            icon.Dispose();
            icons.Dispose();
            menu.Dispose();
            http.Dispose();
            lifetime.Dispose();
        }
        base.Dispose(disposing);
    }

    private sealed record HealthResponse(string Database);
}
