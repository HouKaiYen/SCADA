using Microsoft.Extensions.Configuration;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.DataImport;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.Licensing;
using Microsoft.Extensions.DependencyInjection;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;

namespace Scada.Server.Tests.Database;

/// <summary>依各模組實際的註冊組出測試用服務；背景工作不會啟動。</summary>
internal static class ModuleServices
{
    public static ServiceCollection Create(TemporaryDatabase temporary, IRealtimeUpdates updates)
    {
        ServiceCollection services = new();
        temporary.AddTo(services);
        services.AddSingleton(updates);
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
        // 使用資料夾代替隨身碟
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new("Licensing:TestDrives", Path.GetTempPath())]).Build();
        services.AddSingleton(configuration);
        services.AddLicensing(configuration);
        return services;
    }
}
