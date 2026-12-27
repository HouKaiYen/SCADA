using Scada.Server.Modules.Equipment.Items;
using System.Net;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Accounts;

/// <summary>
/// 授權判斷的查詢結果。需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行（專用測試資料庫）。
/// 資料在交易內建立並回滾；會暫時清掉全案場設定，所以不與其他測試平行。
/// </summary>
[CollectionDefinition(nameof(RoleAccessPostgresTests), DisableParallelization = true)]
[Collection(nameof(RoleAccessPostgresTests))]
public sealed class RoleAccessPostgresTests
{
    private static readonly RequestSource Office = new(IPAddress.Parse("10.20.0.5"), false);
    private static readonly RequestSource Blocked = new(IPAddress.Parse("10.20.0.9"), false);
    private static readonly RequestSource Outside = new(IPAddress.Parse("203.0.113.7"), false);
    private static readonly RequestSource Gateway = new(IPAddress.Parse("10.20.0.5"), true);

    [SkippableFact]
    public async Task VisitorSeesOnlyEnabledPublicSubsystemsFromAllowedSources()
    {
        await using Fixture fixture = await Fixture.CreateAsync(external: false);
        RoleAccess access = fixture.Access;
        ClaimsPrincipal visitor = VisitorPrincipal.Create(Office);

        string[] open = await access.PublicSubsystemsAsync(Office, default);
        Assert.Contains(fixture.Open, open);
        Assert.DoesNotContain(fixture.Closed, open);
        Assert.DoesNotContain(fixture.Disabled, open);
        Assert.Empty(await access.PublicSubsystemsAsync(Blocked, default));
        Assert.Empty(await access.PublicSubsystemsAsync(Outside, default));
        Assert.Empty(await access.PublicSubsystemsAsync(Gateway, default));
        Assert.Empty(await access.PublicSubsystemsAsync(null, default));

        Assert.True(await access.CanViewEquipmentAsync(visitor, fixture.OpenEquipment, default));
        Assert.False(await access.CanViewEquipmentAsync(visitor, fixture.ClosedEquipment, default));
        Assert.False(await access.CanViewEquipmentAsync(visitor, fixture.DisabledEquipment, default));
        Assert.False(await access.CanViewEquipmentAsync(VisitorPrincipal.Create(Outside), fixture.OpenEquipment, default));

        Assert.True(await access.CanViewPageAsync(visitor, RoleAccess.Slug(fixture.Open, fixture.Page), default));
        Assert.False(await access.CanViewPageAsync(visitor, RoleAccess.Slug(fixture.Closed, fixture.Page), default));
        Assert.False(await access.CanViewPageAsync(visitor, RoleAccess.Slug(fixture.Open, Guid.NewGuid()), default));
        Assert.Contains(RoleAccess.Slug(fixture.Open, fixture.Page), (await access.VisiblePagesAsync(visitor, default))!);
        Assert.DoesNotContain(RoleAccess.Slug(fixture.Closed, fixture.Page), (await access.VisiblePagesAsync(visitor, default))!);

        Assert.Equal(new[] { fixture.OpenPoint },
            await access.PointsInAsync([fixture.OpenPoint, fixture.ClosedPoint], [fixture.Open], default));
    }

    [SkippableFact]
    public async Task ExternalEntranceNeedsItsOwnSwitch()
    {
        await using Fixture fixture = await Fixture.CreateAsync(external: true);

        Assert.Contains(fixture.Open, await fixture.Access.PublicSubsystemsAsync(Gateway, default));
    }

    [SkippableFact]
    public async Task EquipmentExceptionReplacesSubsystemGrantForThatEquipment()
    {
        await using Fixture fixture = await Fixture.CreateAsync(external: false);
        RoleAccess access = fixture.Access;

        Assert.True(await access.CanOnEquipmentAsync(fixture.User, fixture.OpenEquipment, RoleActions.ControlStart, default));
        Assert.False(await access.CanOnEquipmentAsync(fixture.User, fixture.ExceptedEquipment, RoleActions.ControlStart, default));
        Assert.True(await access.CanOnEquipmentAsync(fixture.User, fixture.ExceptedEquipment, RoleActions.View, default));
        Assert.False(await access.CanOnEquipmentAsync(fixture.User, fixture.ClosedEquipment, RoleActions.View, default));
        Assert.False(await access.CanOnEquipmentAsync(fixture.User, Guid.NewGuid(), RoleActions.View, default));
        Assert.True(await access.CanControlPointAsync(fixture.User, fixture.OpenPoint, RoleActions.ControlStart, default));
        Assert.False(await access.CanControlPointAsync(fixture.User, Guid.NewGuid(), RoleActions.ControlStart, default));
        Assert.Equal(fixture.OpenEquipment, await access.EquipmentOfPointAsync(fixture.OpenPoint, default));
    }

    [SkippableFact]
    public async Task SavingRoleRejectsUnknownEquipmentAndSubsystem()
    {
        await using Fixture fixture = await Fixture.CreateAsync(external: false);
        RoleService roles = fixture.Roles;

        OperationResult equipment = await roles.SaveAsync("t-role",
            new("Fixture", [], [new(Guid.NewGuid(), [])], []), default);
        OperationResult subsystem = await roles.SaveAsync("t-role",
            new("Fixture", [new("nowhere", [RoleActions.View])], [], []), default);

        Assert.Equal(OperationResult.Invalid, equipment);
        Assert.Equal(OperationResult.Invalid, subsystem);
    }

    private sealed class Fixture : IAsyncDisposable
    {
        private readonly ScadaDbContext database;
        private readonly IDbContextTransaction transaction;

        private Fixture(ScadaDbContext database, IDbContextTransaction transaction)
        {
            this.database = database;
            this.transaction = transaction;
        }

        public RoleAccess Access => new(database, new EquipmentAccessScope(database), new SiteAccessScope(database));
        public RoleService Roles => new(database, new EquipmentAccessScope(database), new SiteAccessScope(database));
        public string Open { get; } = $"t{Guid.NewGuid():N}"[..12];
        public string Closed { get; } = $"t{Guid.NewGuid():N}"[..12];
        public string Disabled { get; } = $"t{Guid.NewGuid():N}"[..12];
        public string User { get; } = $"t{Guid.NewGuid():N}"[..12];
        public Guid Page { get; } = Guid.NewGuid();
        public Guid OpenEquipment { get; } = Guid.NewGuid();
        public Guid ExceptedEquipment { get; } = Guid.NewGuid();
        public Guid ClosedEquipment { get; } = Guid.NewGuid();
        public Guid DisabledEquipment { get; } = Guid.NewGuid();
        public Guid OpenPoint { get; } = Guid.NewGuid();
        public Guid ClosedPoint { get; } = Guid.NewGuid();

        public static async Task<Fixture> CreateAsync(bool external)
        {
            string? connection = Environment.GetEnvironmentVariable("SCADA_SITE_TEST_CONNECTION");
            Assert.False(connection is null && Environment.GetEnvironmentVariable("CI") == "true",
                "CI 未設定 SCADA_SITE_TEST_CONNECTION，PostgreSQL 情境不得略過。");
            Skip.If(connection is null, "未設定 SCADA_SITE_TEST_CONNECTION，略過 PostgreSQL 情境。");
            ScadaDbContext database = new(new DbContextOptionsBuilder<ScadaDbContext>().UseNpgsql(connection).Options);
            await SharedDatabase.MigrateAsync(database);
            Fixture fixture = new(database, await database.Database.BeginTransactionAsync());
            await fixture.SeedAsync(external);
            return fixture;
        }

        private async Task SeedAsync(bool external)
        {
            await database.Set<SiteInternalNetwork>().ExecuteDeleteAsync();
            await database.Set<SiteConfiguration>().ExecuteDeleteAsync();
            database.Add(new SiteConfiguration { PublicViewExternal = external });
            database.AddRange(new SiteInternalNetwork("10.20.0.0/24", false), new SiteInternalNetwork("10.20.0.9/32", true));
            database.Add(new SitePage(Page, $"P{Page:N}"[..12], 0));
            database.AddRange(new SiteSubsystem(Open, true, PublicView: true), new SiteSubsystem(Closed, true),
                new SiteSubsystem(Disabled, false, PublicView: true));
            database.AddRange(new SiteSubsystemPage(Open, Page), new SiteSubsystemPage(Closed, Page),
                new SiteSubsystemPage(Disabled, Page));
            Guid device = Guid.NewGuid();
            database.Add(new Device(device, "ventilation", "Fixture module", "simulation"));
            database.AddRange(new Point(OpenPoint, device, "a", true, true), new Point(ClosedPoint, device, "b", true, true));
            database.AddRange(Equipment(OpenEquipment, Open), Equipment(ExceptedEquipment, Open),
                Equipment(ClosedEquipment, Closed), Equipment(DisabledEquipment, Disabled));
            database.Add(new AccessRole { Id = User, Name = User });
            await database.SaveChangesAsync();
            database.AddRange(
                new EquipmentPoint { PointId = OpenPoint, EquipmentId = OpenEquipment, DisplayOrder = 0 },
                new EquipmentPoint { PointId = ClosedPoint, EquipmentId = ClosedEquipment, DisplayOrder = 0 });
            database.Add(new Account { Username = User, PasswordHash = "x", Role = User });
            database.AddRange(new RoleSubsystemGrant(User, Open, RoleActions.View),
                new RoleSubsystemGrant(User, Open, RoleActions.ControlStart));
            database.Add(new RoleEquipmentException(User, ExceptedEquipment));
            await database.SaveChangesAsync();
        }

        private EquipmentItem Equipment(Guid id, string subsystem) =>
            new() { Id = id, Name = $"E{id:N}"[..12], SubsystemId = subsystem, PageId = Page };

        public async ValueTask DisposeAsync()
        {
            await transaction.RollbackAsync();
            await transaction.DisposeAsync();
            await database.DisposeAsync();
        }
    }
}
