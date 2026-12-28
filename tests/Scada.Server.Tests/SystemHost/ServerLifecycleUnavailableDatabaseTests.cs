using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 寫不進啟停紀錄時，服務仍要能啟動與停止；停止時丟出例外會被服務管理員當成異常結束而重新啟動。
public sealed class ServerLifecycleUnavailableDatabaseTests
{
    private static async Task StartAndStopAsync(int port, CancellationToken token)
    {
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(
            $"Host=127.0.0.1;Port={port};Database=none;Username=none;Password=none;Pooling=false;Timeout=60"));
        await using ServiceProvider provider = services.BuildServiceProvider();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        ServerLifecycle lifecycle = new(scopes, new AuditLog(scopes, NullLogger<AuditLog>.Instance),
            new ServerRestart(new FakeServiceHost(), null!), TimeProvider.System, NullLogger<ServerLifecycle>.Instance);

        // 超過這個時間表示啟動或停止被資料庫卡住
        await lifecycle.StartAsync(token).WaitAsync(TimeSpan.FromSeconds(20), CancellationToken.None);
        await lifecycle.StopAsync(token).WaitAsync(TimeSpan.FromSeconds(10), CancellationToken.None);
    }

    [Fact]
    public async Task RefusedConnectionDoesNotBlockStartOrStop()
    {
        TcpListener closed = new(IPAddress.Loopback, 0);
        closed.Start();
        int port = ((IPEndPoint)closed.LocalEndpoint).Port;
        closed.Stop();

        await StartAndStopAsync(port, default);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task SilentDatabaseDoesNotBlockStartOrStop(bool alreadyCancelled)
    {
        // 只接受連線、永遠不回應
        using TcpListener silent = new(IPAddress.Loopback, 0);
        silent.Start();

        await StartAndStopAsync(((IPEndPoint)silent.LocalEndpoint).Port, new CancellationToken(alreadyCancelled));
    }
}
