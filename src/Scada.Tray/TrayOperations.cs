using System.ComponentModel;
using System.ServiceProcess;

namespace Scada.Tray;

/// <summary>操作結果；未成功且沒有 Error 表示已有操作進行中而忽略。</summary>
internal sealed record OperationResult(bool Succeeded, string? Error);

/// <summary>啟動、重新啟動與停止服務，同一時間只執行一項，且不佔用畫面執行緒。</summary>
internal sealed class TrayOperations(IServiceControl service, Func<TimeSpan, CancellationToken, Task> delay)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(500);
    private int busy;

    public bool Busy => busy != 0;

    /// <summary>正在啟動或重新啟動，期間圖示顯示啟動中。</summary>
    public bool Starting { get; private set; }

    public Task<OperationResult> StartAsync(CancellationToken cancellationToken) =>
        RunAsync(true, () => StartServiceAsync(cancellationToken));

    public Task<OperationResult> StopAsync(CancellationToken cancellationToken) =>
        RunAsync(false, () => StopServiceAsync(cancellationToken));

    public Task<OperationResult> RestartAsync(CancellationToken cancellationToken) =>
        RunAsync(true, async () => await StopServiceAsync(cancellationToken) ?? await StartServiceAsync(cancellationToken));

    private async Task<OperationResult> RunAsync(bool starting, Func<Task<string?>> operation)
    {
        if (Interlocked.Exchange(ref busy, 1) != 0)
        {
            return new(false, null);
        }

        Starting = starting;
        try
        {
            string? error = await Task.Run(operation);
            return new(error is null, error);
        }
        finally
        {
            Starting = false;
            Interlocked.Exchange(ref busy, 0);
        }
    }

    private async Task<string?> StartServiceAsync(CancellationToken cancellationToken)
    {
        const string failed = "啟動 SCADA 失敗：";
        try
        {
            ServiceControllerStatus? status = service.Read().Status;
            if (status is not (ServiceControllerStatus.Running or ServiceControllerStatus.StartPending))
            {
                service.Start();
            }

            for (TimeSpan waited = TimeSpan.Zero; waited < Timeout; waited += Interval)
            {
                switch (service.Read().Status)
                {
                    case ServiceControllerStatus.Running: return null;
                    case ServiceControllerStatus.Stopped: return failed + "服務啟動後又停止了。";
                }
                await delay(Interval, cancellationToken);
            }
            return $"{failed}{Timeout.TotalSeconds} 秒內沒有完成。";
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception)
        {
            return failed + (error.InnerException ?? error).Message;
        }
    }

    private async Task<string?> StopServiceAsync(CancellationToken cancellationToken)
    {
        const string failed = "停止 SCADA 失敗：";
        try
        {
            ServiceControllerStatus? status = service.Read().Status;
            if (status is not (ServiceControllerStatus.Stopped or ServiceControllerStatus.StopPending))
            {
                service.Stop();
            }

            for (TimeSpan waited = TimeSpan.Zero; waited < Timeout; waited += Interval)
            {
                if (service.Read().Status == ServiceControllerStatus.Stopped)
                {
                    return null;
                }
                await delay(Interval, cancellationToken);
            }
            return $"{failed}{Timeout.TotalSeconds} 秒內沒有完成。";
        }
        catch (Exception error) when (error is InvalidOperationException or Win32Exception)
        {
            return failed + (error.InnerException ?? error).Message;
        }
    }
}
