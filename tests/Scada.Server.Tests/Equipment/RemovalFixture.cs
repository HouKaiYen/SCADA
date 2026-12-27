using Microsoft.Extensions.Configuration;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.DataImport;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Licensing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Database;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.Equipment;

/// <summary>
/// 一台放在空調一樓、另外出現在電力一樓的設備，點位有單點規則、手動規則來源、群組成員、發生中事件與圖控標記。
/// 服務依各模組實際的註冊解析。
/// </summary>
internal sealed class RemovalFixture : IAsyncDisposable
{
    public static readonly Guid Floor1 = Guid.NewGuid();
    public static readonly Guid Floor2 = Guid.NewGuid();

    private readonly TemporaryDatabase temporary;
    private readonly ServiceProvider provider;

    private RemovalFixture(TemporaryDatabase temporary, ServiceProvider provider)
    {
        this.temporary = temporary;
        this.provider = provider;
    }

    public Guid Equipment { get; } = Guid.NewGuid();
    public Guid Point { get; } = Guid.NewGuid();
    public Guid OriginRule { get; } = Guid.NewGuid();
    public Guid ManualRule { get; } = Guid.NewGuid();
    public Guid GroupRule { get; } = Guid.NewGuid();
    public Guid Event { get; } = Guid.NewGuid();
    public RecordingUpdates Updates { get; private init; } = null!;

    public ScadaDbContext Open() => temporary.Open();

    public AsyncServiceScope Scope() => provider.CreateAsyncScope();

    public static async Task<RemovalFixture> CreateAsync()
    {
        TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        RecordingUpdates updates = new();
        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddSingleton<IRealtimeUpdates>(updates);
        services.AddSingleton(TimeProvider.System);
        services.AddSite();
        services.AddEquipment();
        services.AddAlarms();
        services.AddGraphics();
        services.AddEnergy();
        services.AddCameras();
        services.AddConfigVersions();
        services.AddLogging();
        services.AddPoints();
        services.AddCommunication();
        services.AddModbus();
        services.AddBacnet();
        services.AddDataImport();
        services.AddEditLocks();
        services.AddMemoryCache();
        services.AddSingleton<ScreenPointCache>();
        // 使用資料夾代替隨身碟；背景工作不會啟動
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new("Licensing:TestDrives", Path.GetTempPath())]).Build();
        services.AddSingleton(configuration);
        services.AddLicensing(configuration);
        RemovalFixture fixture = new(temporary, services.BuildServiceProvider()) { Updates = updates };
        await fixture.SeedAsync();
        return fixture;
    }

    private async Task SeedAsync()
    {
        await using ScadaDbContext database = Open();
        Guid device = Guid.NewGuid();
        database.Add(new Device(device, "ventilation", "Fixture", "simulation"));
        database.Add(new Point(Point, device, "Trip", true, true));
        database.Add(new SitePage(Floor1, "一樓", 0));
        database.Add(new SitePage(Floor2, "二樓", 1));
        foreach (string id in new[] { "hvac", "power" })
        {
            SiteSubsystem? row = await database.Set<SiteSubsystem>().SingleOrDefaultAsync(item => item.Id == id);
            if (row is null)
            {
                database.Add(new SiteSubsystem(id, true));
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(row with { Enabled = true });
            }
        }
        await database.SaveChangesAsync();
        database.AddRange(new SiteSubsystemPage("hvac", Floor1), new SiteSubsystemPage("hvac", Floor2),
            new SiteSubsystemPage("power", Floor1));
        await database.SaveChangesAsync();
        database.Add(new EquipmentItem { Id = Equipment, Name = "風機", SubsystemId = "hvac", PageId = Floor1 });
        database.Add(new EquipmentPoint { PointId = Point, EquipmentId = Equipment });
        database.Add(new EquipmentPlacement(Equipment, "power", Floor1));
        database.Add(new PointPlacement(Point, "power", Floor1));
        database.Add(new GraphicPage { SubsystemId = "hvac", PageId = Floor1, Layout = "{}" });
        database.Add(new GraphicPage { SubsystemId = "power", PageId = Floor1, Layout = "{}" });
        await database.SaveChangesAsync();
        database.Add(new GraphicEquipmentMarker("hvac", Floor1, Equipment, 1, 1));
        database.Add(new GraphicEquipmentMarker("power", Floor1, Equipment, 2, 2));
        database.Add(new GraphicPointMarker("power", Floor1, Point, 3, 3));
        database.Add(new AlarmRule(OriginRule, "跳脫", "hvac", 1, null, Point));
        database.Add(new AlarmRule(ManualRule, "手動", "hvac", 3, null));
        database.Add(new AlarmRule(GroupRule, "群組", "hvac", 3, null));
        await database.SaveChangesAsync();
        database.Add(new AlarmSource(OriginRule, Point, 1));
        database.Add(new AlarmSource(ManualRule, Point, 1));
        database.Add(new AlarmSource(GroupRule, Point, 1));
        database.Add(new AlarmGroup(GroupRule, null, null, 0));
        database.Add(new AlarmGroupMember(GroupRule, Point, null));
        database.Add(new AlarmEvent
        {
            Id = Event,
            RuleId = OriginRule,
            RuleName = "跳脫",
            RuleCategory = "hvac",
            RaisedAt = DateTime.UtcNow.AddMinutes(-1)
        });
        await database.SaveChangesAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await provider.DisposeAsync();
        await temporary.DisposeAsync();
    }

    internal sealed class RecordingUpdates : IRealtimeUpdates
    {
        public int AlarmChanges { get; private set; }
        public List<AlarmPush> Pushed { get; } = [];

        public Task PointSamplesChangedAsync(IReadOnlyList<PointSample> samples) => Task.CompletedTask;
        public Task AlarmsChangedAsync()
        {
            AlarmChanges++;
            return Task.CompletedTask;
        }
        public Task AlarmsAcknowledgedAsync() => Task.CompletedTask;
        public void DisconnectVisitors() { }
        public Task AlarmReactionsChangedAsync() => Task.CompletedTask;
        public Task AlarmGroupsChangedAsync() => Task.CompletedTask;
        public Task AlarmEventsAsync(IReadOnlyList<AlarmPush> events)
        {
            Pushed.AddRange(events);
            return Task.CompletedTask;
        }
    }
}
