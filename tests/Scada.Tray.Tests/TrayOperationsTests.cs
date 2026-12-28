using System.ComponentModel;
using System.ServiceProcess;

namespace Scada.Tray.Tests;

public sealed class TrayOperationsTests
{
    private readonly FakeService service = new();

    [Fact]
    public async Task QuitStopsTheServiceAndWaitsUntilStopped()
    {
        service.Pending = 3;
        OperationResult result = await Create().StopAsync(CancellationToken.None);
        Assert.Equal(new OperationResult(true, null), result);
        Assert.Equal(["stop"], service.Calls);
        Assert.Equal(ServiceControllerStatus.Stopped, service.Status);
    }

    [Fact]
    public async Task QuitSucceedsWithoutStoppingWhenAnotherUserAlreadyStopped()
    {
        service.Status = ServiceControllerStatus.Stopped;
        Assert.True((await Create().StopAsync(CancellationToken.None)).Succeeded);
        Assert.Empty(service.Calls);
    }

    [Fact]
    public async Task RefusedStopReportsTheReason()
    {
        service.Refusal = new InvalidOperationException("無法停止", new Win32Exception("存取被拒。"));
        OperationResult result = await Create().StopAsync(CancellationToken.None);
        Assert.False(result.Succeeded);
        Assert.Equal("停止 SCADA 失敗：存取被拒。", result.Error);
    }

    [Fact]
    public async Task StopThatNeverCompletesTimesOut()
    {
        service.Pending = int.MaxValue;
        OperationResult result = await Create().StopAsync(CancellationToken.None);
        Assert.False(result.Succeeded);
        Assert.Equal("停止 SCADA 失敗：60 秒內沒有完成。", result.Error);
    }

    [Fact]
    public async Task RestartStopsThenStarts()
    {
        service.Pending = 2;
        Assert.True((await Create().RestartAsync(CancellationToken.None)).Succeeded);
        Assert.Equal(["stop", "start"], service.Calls);
        Assert.Equal(ServiceControllerStatus.Running, service.Status);
    }

    [Fact]
    public async Task RestartDoesNotStartWhenStopIsRefused()
    {
        service.Refusal = new Win32Exception("存取被拒。");
        Assert.False((await Create().RestartAsync(CancellationToken.None)).Succeeded);
        Assert.Equal(["stop"], service.Calls);
    }

    [Fact]
    public async Task StartWaitsUntilRunning()
    {
        service.Status = ServiceControllerStatus.Stopped;
        service.Pending = 2;
        Assert.True((await Create().StartAsync(CancellationToken.None)).Succeeded);
        Assert.Equal(["start"], service.Calls);
    }

    [Fact]
    public async Task StartThatFallsBackToStoppedFails()
    {
        service.Status = ServiceControllerStatus.Stopped;
        service.StartResult = ServiceControllerStatus.Stopped;
        OperationResult result = await Create().StartAsync(CancellationToken.None);
        Assert.Equal("啟動 SCADA 失敗：服務啟動後又停止了。", result.Error);
    }

    [Fact]
    public async Task ClicksAreIgnoredWhileAnOperationRuns()
    {
        TaskCompletionSource release = new();
        service.Pending = 2;
        TrayOperations operations = new(service, (_, _) => release.Task);
        Task<OperationResult> restart = operations.RestartAsync(CancellationToken.None);
        Assert.True(operations.Busy);
        Assert.True(operations.Starting);
        Assert.Equal(new OperationResult(false, null), await operations.StopAsync(CancellationToken.None));
        release.SetResult();
        Assert.True((await restart).Succeeded);
        Assert.False(operations.Busy);
        Assert.Equal(["stop", "start"], service.Calls);
    }

    private TrayOperations Create() => new(service, (_, _) => Task.CompletedTask);

    private sealed class FakeService : IServiceControl
    {
        private ServiceControllerStatus target;

        public ServiceControllerStatus Status { get; set; } = ServiceControllerStatus.Running;
        public ServiceControllerStatus StartResult { get; set; } = ServiceControllerStatus.Running;
        public Exception? Refusal { get; set; }
        /// <summary>每次啟停後還要查詢幾次才到達目標狀態。</summary>
        public int Pending { get; set; }
        private int remaining;
        public List<string> Calls { get; } = [];

        public ServiceSnapshot Read()
        {
            if (remaining > 0 && --remaining == 0)
            {
                Status = target;
            }
            return new(Status);
        }

        public void Start() => Change("start", ServiceControllerStatus.StartPending, StartResult);

        public void Stop() => Change("stop", ServiceControllerStatus.StopPending, ServiceControllerStatus.Stopped);

        private void Change(string call, ServiceControllerStatus between, ServiceControllerStatus result)
        {
            Calls.Add(call);
            if (Refusal is not null)
            {
                throw Refusal;
            }
            target = result;
            remaining = Pending;
            Status = Pending == 0 ? result : between;
        }
    }
}
