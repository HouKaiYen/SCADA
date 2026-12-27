using System.Net;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Api;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Screens.Overview;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Realtime;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。總覽依帳號查詢權限，不因螢幕數量增加。</summary>
public sealed class OverviewAudiencePostgresTests
{
    [SkippableFact]
    public async Task ScreensOfOneAccountShareItsPermissionLookup()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        await using ScadaDbContext database = temporary.Open();
        string[] all = ["fixture-a", "fixture-b", "fixture-c"], subsystems = all[..2];
        await database.Set<SiteSubsystem>().ExecuteDeleteAsync();
        database.AddRange(all.Select((id, index) => new SiteSubsystem(id, true, index)));
        database.Add(new AccessRole { Id = "viewers", Name = "viewers" });
        await database.SaveChangesAsync();
        database.AddRange(subsystems.Select(id => new RoleSubsystemGrant("viewers", id, RoleActions.View)));
        database.AddRange(new Account { Username = "viewer", PasswordHash = "x", Role = "viewers" },
            new Account { Username = "engineer", PasswordHash = "x", Role = AccountRoles.Engineer });
        await database.SaveChangesAsync();

        RecordingHub<Overview> hub = new("OverviewChanged");
        AccountSessions sessions = new(TimeProvider.System, new SilentAudit());
        RealtimeSubscriptions subscriptions = new();
        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddScoped<IEquipmentScope, Modules.Equipment.Items.EquipmentAccessScope>();
        services.AddScoped<ISiteViewingScope, SiteAccessScope>();
        services.AddScoped<RoleAccess>();
        services.AddScoped(provider => new OverviewService(provider.GetRequiredService<ScadaDbContext>(),
            provider.GetRequiredService<RoleAccess>(), null!, new CurrentReadings()));
        await using ServiceProvider provider = services.BuildServiceProvider();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();
        using OverviewWorker worker = new(hub, subscriptions, sessions, new VisitorConnections(scopes, subscriptions), scopes,
            TimeProvider.System, NullLogger<OverviewWorker>.Instance);

        void Open(string id, ClaimsPrincipal principal)
        {
            subscriptions.Add(id, principal);
            subscriptions.Select(id, OverviewService.Screen);
        }
        async Task<int> CommandsAsync()
        {
            hub.Reset();
            temporary.ForgetTouchedTables();
            await worker.PublishAsync(default);
            return temporary.Commands;
        }

        Open("wall-1", SignedIn(sessions, "viewer"));
        int single = await CommandsAsync();
        Assert.Equal(subsystems, Shown(hub, "wall-1"));

        Open("wall-2", SignedIn(sessions, "viewer"));
        Open("wall-3", SignedIn(sessions, "viewer"));
        Assert.Equal(single, await CommandsAsync());
        Assert.Empty(hub.For("wall-1"));
        Assert.Equal(subsystems, Shown(hub, "wall-2"));
        Assert.Equal(subsystems, Shown(hub, "wall-3"));

        // 不同身分各自查詢，不共用結果
        Open("engineer", SignedIn(sessions, "engineer"));
        Open("visitor", VisitorPrincipal.Create(new RequestSource(IPAddress.Loopback, false)));
        await CommandsAsync();
        Assert.Equal(all, Shown(hub, "engineer"));
        Assert.Empty(Shown(hub, "visitor"));

        // 取消權限在下一次更新生效
        await database.Set<RoleSubsystemGrant>().Where(grant => grant.SubsystemId == subsystems[0]).ExecuteDeleteAsync();
        await CommandsAsync();
        Assert.All(["wall-1", "wall-2", "wall-3"], id => Assert.Equal([subsystems[1]], Shown(hub, id)));
    }

    private static string[] Shown(RecordingHub<Overview> hub, string id) =>
        [.. Assert.Single(hub.For(id)).Subsystems.Select(item => item.Id)];

    private static ClaimsPrincipal SignedIn(AccountSessions sessions, string username) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.Name, username), new Claim(AccountSessions.ClaimType, sessions.Create(username, null, null))], "test"));

    private sealed class SilentAudit : IAuditLog
    {
        public Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
