using System.Runtime.Versioning;
using System.Security.Claims;
using System.ServiceProcess;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 規格 system-settings「重新啟動 SCADA」：回覆後正常關閉，並以非零代碼結束讓服務重新啟動。
public sealed class ServerRestartTests
{
    private sealed class Response : HttpResponseFeature
    {
        private readonly List<(Func<object, Task> Callback, object State)> _completed = [];

        public override void OnCompleted(Func<object, Task> callback, object state) => _completed.Add((callback, state));

        public async Task CompleteAsync()
        {
            foreach ((Func<object, Task> callback, object state) in _completed)
            {
                await callback(state);
            }
        }
    }

    private sealed class Application(List<string> steps) : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => default;
        public CancellationToken ApplicationStopping => default;
        public CancellationToken ApplicationStopped => default;
        public void StopApplication() => steps.Add("stop");
    }

    private sealed class Lifetime : ServiceBase, IHostLifetime
    {
        public Task WaitForStartAsync(CancellationToken cancellationToken) => Task.CompletedTask;
        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private readonly List<string> _steps = [];
    private readonly Response _response = new();

    private (HostController Controller, ServerRestart Restart) Create(bool installed)
    {
        FakeServiceHost host = new() { Installed = installed, Steps = _steps };
        ServerRestart restart = new(host, new Application(_steps));
        DefaultHttpContext context = new();
        context.Features.Set<IHttpResponseFeature>(_response);
        context.User = new(new ClaimsIdentity([new(ClaimTypes.Name, "engineer1")], "test"));
        HostController controller = new(host, null!, restart, null!, null!, null!, null!)
        {
            ControllerContext = new ControllerContext { HttpContext = context },
        };
        return (controller, restart);
    }

    [Fact]
    public async Task InstalledServerStopsWithFailureAfterAccepting()
    {
        (HostController controller, ServerRestart restart) = Create(installed: true);

        IResult result = controller.Restart();

        Assert.IsType<Accepted>(result);
        Assert.Equal("engineer1", restart.RequestedBy);
        Assert.Empty(_steps);

        await _response.CompleteAsync();

        Assert.Equal(["failure", "stop"], _steps);
    }

    [Fact]
    public async Task DevelopmentServerRefusesAndKeepsRunning()
    {
        (HostController controller, ServerRestart restart) = Create(installed: false);

        IResult result = controller.Restart();
        await _response.CompleteAsync();

        Assert.Equal(StatusCodes.Status409Conflict, Assert.IsType<ProblemHttpResult>(result).StatusCode);
        Assert.Null(restart.RequestedBy);
        Assert.Empty(_steps);
    }

    [SkippableFact]
    [SupportedOSPlatform("windows")]
    public void FailureIsReportedToTheProcessAndTheWindowsService()
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "Windows 服務只能在 Windows 建立。");
        int previous = Environment.ExitCode;
        using Lifetime lifetime = new();
        try
        {
            new WindowsServiceHost(lifetime).ReportFailure();

            Assert.NotEqual(0, Environment.ExitCode);
            Assert.NotEqual(0, lifetime.ExitCode);
        }
        finally
        {
            Environment.ExitCode = previous;
        }
    }
}
