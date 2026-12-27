using Scada.Server.Modules.Alarms.LiveAlarms;
using System.Collections.Concurrent;
using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Scada.Server.Api;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Realtime;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Alarms;

/// <summary>
/// 警報事件推送給誰、內容遮蔽什麼。需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（專用測試資料庫）。
/// </summary>
public sealed class AlarmPushAudiencePostgresTests
{
    [SkippableFact]
    public async Task EachConnectionReceivesOnlyTheAlarmsItMayView()
    {
        string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
        Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
            "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
        Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
        await using ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
        await SharedDatabase.MigrateAsync(database);

        string role = $"r{Guid.NewGuid():N}"[..12], viewer = $"v{Guid.NewGuid():N}", engineer = $"e{Guid.NewGuid():N}";
        database.Add(new AccessRole { Id = role, Name = role });
        await database.SaveChangesAsync();
        database.AddRange(new RoleSubsystemGrant(role, "mine", RoleActions.View),
            new Account { Username = viewer, PasswordHash = "x", Role = role },
            new Account { Username = engineer, PasswordHash = "x", Role = AccountRoles.Engineer });
        await database.SaveChangesAsync();

        Guid linked = Guid.NewGuid(), unlinked = Guid.NewGuid();
        RecordingHub hub = new();
        AccountSessions sessions = new(TimeProvider.System, new SilentAudit());
        ServiceCollection services = new();
        services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(connection));
        services.AddScoped<IEquipmentScope, NoEquipment>();
        services.AddSingleton<ISiteViewingScope>(new OpenSite("open", linked));
        services.AddScoped<RoleAccess>();
        services.AddScoped<IAlarmAudience, AlarmAudience>();
        await using ServiceProvider provider = services.BuildServiceProvider();
        IServiceScopeFactory scopes = provider.GetRequiredService<IServiceScopeFactory>();

        RealtimeSubscriptions subscriptions = new();
        using ScreenPointCache cache = new();
        RealtimeUpdates updates = new(hub, NullLogger<RealtimeUpdates>.Instance, subscriptions, sessions, scopes, cache,
            new VisitorConnections(scopes, subscriptions));
        subscriptions.Add("visitor", VisitorPrincipal.Create(new RequestSource(IPAddress.Loopback, false)));
        subscriptions.Add("viewer", SignedIn(sessions, viewer));
        subscriptions.Add("engineer", SignedIn(sessions, engineer));
        subscriptions.Add("ended", new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, engineer)], "test")));

        AlarmPush[] events = [
            Alarm("open-page", "open", linked),
            Alarm("open-unlinked", "open", unlinked),
            Alarm("mine", "mine"),
            Alarm("other", "other"),
            Alarm("group-mine", "other", members: ["mine"]),
            Alarm("group-open", "other", members: ["open"]),
        ];
        // 每條連線的推送限時 2 秒，逾時只記錄；先送一次讓資料模型與查詢編譯完成，再驗證第二次
        await updates.AlarmEventsAsync(events);
        hub.Reset();
        await updates.AlarmEventsAsync(events);

        Assert.Equal(["open-page"], hub.TextsFor("visitor"));
        Assert.Equal(["group-mine", "mine"], hub.TextsFor("viewer"));
        Assert.Equal(["group-mine", "group-open", "mine", "open-page", "open-unlinked", "other"], hub.TextsFor("engineer"));
        Assert.Empty(hub.TextsFor("ended"));

        AlarmPush hidden = Assert.Single(hub.For("visitor"));
        Assert.Null(hidden.AcknowledgedBy);
        Assert.Null(hidden.Rule);
        Assert.All(hub.For("viewer"), alarm => Assert.Equal(("operator", "rule"), (alarm.AcknowledgedBy, alarm.Rule)));
    }

    private static AlarmPush Alarm(string text, string subsystem, Guid? page = null, string[]? members = null) =>
        new(Guid.NewGuid(), "raised", "high", text, subsystem, page, null, null, DateTime.UtcNow, "/target", "operator",
            DateTime.UtcNow, "rule")
        {
            MemberSubsystems = members ?? []
        };

    private static ClaimsPrincipal SignedIn(AccountSessions sessions, string username) =>
        new(new ClaimsIdentity([new Claim(ClaimTypes.Name, username),
            new Claim(AccountSessions.ClaimType, sessions.Create(username, null, null))], "test"));

    private sealed class NoEquipment : IEquipmentScope
    {
        public Task<Guid?> EquipmentOfPointAsync(Guid pointId, CancellationToken token) => throw new NotSupportedException();
        public Task<string?> SubsystemOfAsync(Guid equipmentId, CancellationToken token) => throw new NotSupportedException();
        public Task<bool> IsInAsync(Guid equipmentId, string[] subsystems, CancellationToken token) =>
            throw new NotSupportedException();
        public Task<int> CountExistingAsync(Guid[] equipment, CancellationToken token) => throw new NotSupportedException();
        public Task<HashSet<Guid>> PointsInAsync(IReadOnlyCollection<Guid> points, string[] subsystems, CancellationToken token) =>
            throw new NotSupportedException();
    }

    private sealed class OpenSite(string subsystem, Guid page) : ISiteViewingScope
    {
        public bool IsSubsystem(string subsystemId) => true;
        public Task<string[]> PublicSubsystemsAsync(RequestSource source, CancellationToken token) =>
            Task.FromResult<string[]>([subsystem]);
        public Task<bool> HasPageAsync(string subsystemId, Guid pageId, CancellationToken token) =>
            Task.FromResult(pageId == page);
        public Task<List<(string SubsystemId, Guid PageId)>> PagesInAsync(string[] subsystems, CancellationToken token) =>
            throw new NotSupportedException();
    }

    private sealed class SilentAudit : IAuditLog
    {
        public Task WriteAsync(AuditEvent entry, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class RecordingHub : IHubContext<RealtimeHub>, IHubClients
    {
        private readonly ConcurrentDictionary<string, ConcurrentQueue<AlarmPush>> sent = new();

        public void Reset() => sent.Clear();
        public IHubClients Clients => this;
        public IGroupManager Groups => throw new NotSupportedException();

        public AlarmPush[] For(string id) => sent.TryGetValue(id, out ConcurrentQueue<AlarmPush>? items) ? [.. items] : [];
        public string[] TextsFor(string id) => [.. For(id).Select(item => item.Text).Order(StringComparer.Ordinal)];

        ISingleClientProxy IHubClients.Client(string connectionId) => new Proxy(sent.GetOrAdd(connectionId, _ => new()));
        IClientProxy IHubClients<IClientProxy>.Client(string connectionId) => ((IHubClients)this).Client(connectionId);
        public IClientProxy All => throw new NotSupportedException();
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => throw new NotSupportedException();
        IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => throw new NotSupportedException();
        public IClientProxy Group(string groupName) => throw new NotSupportedException();
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) =>
            throw new NotSupportedException();
        IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => throw new NotSupportedException();
        public IClientProxy User(string userId) => throw new NotSupportedException();
        public IClientProxy Users(IReadOnlyList<string> userIds) => throw new NotSupportedException();
    }

    private sealed class Proxy(ConcurrentQueue<AlarmPush> items) : ISingleClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            Assert.Equal("AlarmEvent", method);
            items.Enqueue((AlarmPush)args[0]!);
            return Task.CompletedTask;
        }

        public Task<T> InvokeCoreAsync<T>(string method, object?[] args, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }
}
