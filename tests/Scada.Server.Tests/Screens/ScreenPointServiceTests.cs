using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Screens.Resolvers;
using System.Security.Claims;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Tests.Screens;

/// <summary>畫面訂閱的點位解析：權限、畫面不存在、快取與內容變更時清除快取。</summary>
public sealed class ScreenPointServiceTests
{
    private sealed class FakeResolver(string prefix) : IScreenResolver
    {
        public bool Allowed { get; set; } = true;
        public Guid[]? Points { get; set; } = [Guid.NewGuid()];
        public int Resolved { get; private set; }

        public bool Handles(string screen) => screen.StartsWith(prefix, StringComparison.Ordinal);

        public Task<bool> CanViewAsync(ClaimsPrincipal principal, string screen, CancellationToken token) =>
            Task.FromResult(Allowed);

        public Task<Guid[]?> PointsAsync(string screen, string[]? only, CancellationToken token)
        {
            Resolved++;
            return Task.FromResult(Points);
        }
    }

    private static readonly ClaimsPrincipal User = new(new ClaimsIdentity("test"));

    private static (ScreenPointService Service, FakeResolver Page, ScreenPointCache Cache) Create()
    {
        FakeResolver page = new("page:");
        ScreenPointCache cache = new();
        return (new ScreenPointService([page, new FakeResolver("graphics:")], cache), page, cache);
    }

    [Fact]
    public async Task ReturnsPointsOfAViewableScreen()
    {
        (ScreenPointService service, FakeResolver page, _) = Create();

        IReadOnlySet<Guid>? points = await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None);

        Assert.Equal(page.Points!, points!);
    }

    [Fact]
    public async Task DeniesScreensTheAccountCannotView()
    {
        (ScreenPointService service, FakeResolver page, _) = Create();
        page.Allowed = false;

        Assert.Null(await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None));
    }

    [Fact]
    public async Task UnknownOrMissingScreensResolveToNothing()
    {
        (ScreenPointService service, FakeResolver page, _) = Create();
        Assert.Null(await service.ResolveAsync(User, "overview", CancellationToken.None));

        page.Points = null;
        Assert.Null(await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None));
    }

    [Fact]
    public async Task PointsReadBeforeAChangeAreNotKept()
    {
        using ScreenPointCache cache = new();
        Guid[] old = [Guid.NewGuid()], updated = [Guid.NewGuid()];
        TaskCompletionSource<Guid[]?> reading = new();

        Task<IReadOnlySet<Guid>?> first = cache.GetOrCreateAsync("page:hvac:1", () => reading.Task);
        cache.Invalidate();
        reading.SetResult(old);
        await first;

        Assert.Equal(updated, (await cache.GetOrCreateAsync("page:hvac:1", () => Task.FromResult<Guid[]?>(updated)))!);
    }

    [Fact]
    public async Task CachesPointsUntilContentChanges()
    {
        (ScreenPointService service, FakeResolver page, ScreenPointCache cache) = Create();
        int notified = 0;
        cache.Invalidated += () => notified++;

        await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None);
        await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None);
        Assert.Equal(1, page.Resolved);

        Guid added = Guid.NewGuid();
        page.Points = [added];
        cache.Invalidate();

        Assert.Equal(1, notified);
        Assert.Equal([added], (await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None))!);
        Assert.Equal(2, page.Resolved);
    }

    [Fact]
    public async Task PermissionIsCheckedOnEveryResolveEvenWhenCached()
    {
        (ScreenPointService service, FakeResolver page, _) = Create();
        await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None);

        page.Allowed = false;

        Assert.Null(await service.ResolveAsync(User, "page:hvac:1", CancellationToken.None));
    }
}
