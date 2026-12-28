using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.SystemHost;

namespace Scada.Server.Tests.SystemHost;

// 任務 2.5：記錄服務的啟動與停止，區分網頁重新啟動、主機停止與異常結束；系統設定頁列出最近操作。
public sealed class ServerLifecyclePostgresTests
{
    private sealed class Application : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => default;
        public CancellationToken ApplicationStopping => default;
        public CancellationToken ApplicationStopped => default;
        public void StopApplication() { }
    }

    [SkippableFact]
    public async Task StartsAndStopsTellWhyTheServerStopped()
    {
        await using TestSchema schema = await TestSchema.CreateAsync();
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(schema.Connection));
        await using ServiceProvider provider = services.BuildServiceProvider();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        AuditLog audit = new(scopes, NullLogger<AuditLog>.Instance);
        (ServerLifecycle, ServerRestart) Run()
        {
            ServerRestart restart = new(new FakeServiceHost(), new Application());
            return (new(scopes, audit, restart, TimeProvider.System, NullLogger<ServerLifecycle>.Instance), restart);
        }

        // 第一次啟動後由主機停止
        (ServerLifecycle first, _) = Run();
        await first.StartAsync(default);
        await first.StopAsync(default);
        // 由網頁重新啟動
        (ServerLifecycle second, ServerRestart requested) = Run();
        await second.StartAsync(default);
        requested.Request("engineer1");
        await second.StopAsync(default);
        // 沒有停止紀錄就再次啟動
        (ServerLifecycle third, _) = Run();
        await third.StartAsync(default);
        (ServerLifecycle fourth, _) = Run();
        await fourth.StartAsync(default);

        await using ScadaDbContext database = schema.Open();
        List<string> events = await database.Set<AuditEvent>().OrderBy(item => item.OccurredAt)
            .Select(item => item.Operation + " " + item.Actor).ToListAsync();
        Assert.Equal(
        [
            "server.start system", "server.stop 主機",
            "server.start system", "server.stop-for-restart engineer1",
            "server.start system",
            "server.abnormal-end system", "server.start system",
        ], events);
    }

    [SkippableFact]
    public async Task RecentSystemOperationsListOnlyCompletedOnes()
    {
        await using TestSchema schema = await TestSchema.CreateAsync();
        await using ScadaDbContext database = schema.Open();
        DateTimeOffset start = new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero);
        (string Operation, int Status)[] written =
        [
            ("server.start", 200), ("server.restart", 202), ("server.restart", 403), ("startup-setting.update", 204),
            ("startup-setting.update", 409), ("licensing.trial-renew", 201), ("licensing.import", 200),
            ("licensing.read", 403), ("server.stop-for-restart", 200), ("server.stop", 200),
            ("server.abnormal-end", 200), ("session.reset", 200),
        ];
        database.AddRange(written.Select((item, index) =>
            new AuditEvent(Guid.NewGuid(), start.AddMinutes(index), "someone", item.Operation, null, item.Status)));
        await database.SaveChangesAsync();
        AuditReader reader = new(database, new AuditTargetNames([]), []);

        Assert.True(AuditReader.TryParseCategory("system", out AuditReader.Category category));
        List<AuditReader.Entry> entries = await reader.ListAsync(10, new(null, null, null, null, category), default);

        Assert.Equal(["server.abnormal-end", "server.stop", "licensing.import", "licensing.trial-renew",
            "startup-setting.update", "server.restart", "server.start"], entries.Select(entry => entry.Operation));
    }
}
