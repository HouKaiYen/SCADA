using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.Tracking;
using Scada.Server.Modules.Licensing.UsbDrives;
using Scada.Server.Modules.Points;

namespace Scada.Server.Tests.Licensing;

// 規格 trial-renewal：再次啟用試用。
public sealed class TrialRenewalTests
{
    [Fact]
    public void RenewedClockStartsOver()
    {
        TrialClock ended = new(TimeSpan.FromHours(2), TimeSpan.FromHours(3));

        TrialClock renewed = ended.Renew();

        Assert.False(renewed.Ended);
        Assert.Equal(TimeSpan.FromHours(2), renewed.Left);
    }

#if DEBUG
    [SkippableFact]
    public async Task EndedTrialCanBeRenewedAnyNumberOfTimes()
    {
        await using Fixture fixture = await Fixture.CreateAsync();
        LicenseWorker worker = fixture.Worker;
        await worker.RefreshAsync(default);
        Assert.False(await worker.RenewTrialAsync(default), "試用仍在進行時不得延長");

        for (int round = 0; round < 6; round++)
        {
            fixture.Clock.Advance(TimeSpan.FromHours(2));
            await worker.RefreshAsync(default);
            Assert.False(worker.Allowed);

            Assert.True(await worker.RenewTrialAsync(default));

            Assert.True(worker.Allowed);
            await worker.RefreshAsync(default);
            Assert.Equal(TimeSpan.FromHours(2), worker.Trial.Left);
        }
    }

    [SkippableFact]
    public async Task TrialThatRanOutSinceTheLastRefreshCanBeRenewed()
    {
        await using Fixture fixture = await Fixture.CreateAsync();
        await fixture.Worker.RefreshAsync(default);
        fixture.Clock.Advance(TimeSpan.FromHours(2));

        Assert.True(await fixture.Worker.RenewTrialAsync(default));
    }

    [SkippableFact]
    public async Task SimultaneousRenewalsSucceedOnlyOnce()
    {
        await using Fixture fixture = await Fixture.CreateAsync();
        await fixture.Worker.RefreshAsync(default);
        fixture.Clock.Advance(TimeSpan.FromHours(2));

        bool[] results = await Task.WhenAll(Enumerable.Range(0, 2)
            .Select(_ => Task.Run(() => fixture.Worker.RenewTrialAsync(default))));

        Assert.Single(results, renewed => renewed);
        Assert.Equal(TimeSpan.FromHours(2), fixture.Worker.Trial.Left);
    }

    [SkippableFact]
    public async Task SufficientLicenseRefusesAndExceededLicenseKeepsTheTrialRules()
    {
        await using Fixture fixture = await Fixture.CreateAsync();
        fixture.PlugLicense(points: 1);
        await fixture.EnablePointsAsync(1);
        LicenseState licensed = await fixture.Worker.RefreshAsync(default);
        Assert.False(licensed.IsTrial);
        fixture.Clock.Advance(TimeSpan.FromHours(3));
        Assert.False(await fixture.Worker.RenewTrialAsync(default), "授權足夠時不需試用");

        await fixture.EnablePointsAsync(1);
        await fixture.Worker.RefreshAsync(default);
        fixture.Clock.Advance(TimeSpan.FromHours(2));
        await fixture.Worker.RefreshAsync(default);
        Assert.False(fixture.Worker.Allowed, "超過授權點數時試用會結束");

        Assert.True(await fixture.Worker.RenewTrialAsync(default));

        Assert.True(fixture.Worker.Allowed);
        Assert.Equal(1, fixture.Worker.Current.Grant?.PointLimit);
    }

    private sealed class Fixture : IAsyncDisposable, IUsbDrives
    {
        private static readonly string DriveId = new('a', 64);
        private readonly RSA _issuer = RSA.Create(3072);
        private readonly List<string> _files = [];
        private readonly TestSchema _schema;
        private readonly ServiceProvider _provider;

        private Fixture(TestSchema schema)
        {
            _schema = schema;
            IConfiguration configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Licensing:PublicKey"] = _issuer.ExportSubjectPublicKeyInfoPem(),
                ["Licensing:TrialMinutes"] = "120",
            }).Build();
            ServiceCollection services = new();
            services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(schema.Connection));
            services.AddScoped<PointQuota>();
            services.AddScoped<IPointUsage, PointUsage>();
            services.AddSingleton(_ => Worker!);
            _provider = services.BuildServiceProvider();
            Worker = new(_provider.GetRequiredService<IServiceScopeFactory>(), this, new LicenseVerifier(configuration),
                configuration, Clock, NullLogger<LicenseWorker>.Instance);
        }

        public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2027, 6, 1, 0, 0, 0, TimeSpan.Zero));

        public LicenseWorker Worker { get; }

        public static async Task<Fixture> CreateAsync() => new(await TestSchema.CreateAsync());

        public IReadOnlyList<UsbDrive> Connected() => _files.Count == 0 ? [] : [new(DriveId, "test")];

        public IReadOnlyList<string> LicenseFiles() => _files;

        public void PlugLicense(int points)
        {
            byte[] payload = JsonSerializer.SerializeToUtf8Bytes(new
            {
                version = 2,
                driveId = DriveId,
                pointLimit = points,
                issuedAt = Clock.GetUtcNow(),
                expiresOn = (string?)null,
            });
            _files.Add(JsonSerializer.Serialize(new LicenseDocument(Convert.ToBase64String(payload),
                Convert.ToBase64String(_issuer.SignData(payload, HashAlgorithmName.SHA256, RSASignaturePadding.Pss))),
                JsonSerializerOptions.Web));
        }

        public async Task EnablePointsAsync(int count)
        {
            await using ScadaDbContext database = _schema.Open();
            Device device = new(Guid.NewGuid(), "ventilation", $"Fixture {Guid.NewGuid():N}", "simulation");
            database.Add(device);
            database.AddRange(Enumerable.Range(0, count)
                .Select(index => new Point(Guid.NewGuid(), device.Id, $"P{Guid.NewGuid():N}", true, false)));
            await database.SaveChangesAsync();
        }

        public async ValueTask DisposeAsync()
        {
            Worker.Dispose();
            _issuer.Dispose();
            await _provider.DisposeAsync();
            await _schema.DisposeAsync();
        }
    }
#endif
}
