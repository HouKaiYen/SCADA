using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using System.Net;
using Scada.Server.Api;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;

WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = WindowsServiceHelpers.IsWindowsService() ? AppContext.BaseDirectory : null
});
builder.Services.AddWindowsService(options => options.ServiceName = "SCADA");
// 建置時產生 OpenAPI 文件會執行到這裡但不連線資料庫，給一個不使用的連線字串。
bool generatingOpenApi = System.Reflection.Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";
string connectionString = builder.Configuration.GetConnectionString("Scada")
    ?? (generatingOpenApi ? "Host=localhost;Database=openapi" : null)
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Scada before starting SCADA.");
string localConnectionString = DeploymentAccess.RequireLocalDatabase(connectionString);
DeploymentAccess deploymentAccess = new(builder.Configuration.GetSection("Deployment:AllowedNetworks")
    .GetChildren().Select(setting => setting.Value));
LoopbackProxyAccess? proxyAccess = null;
IConfigurationSection proxySettings = builder.Configuration.GetSection("Deployment:Proxy");
if (proxySettings.Exists())
{
    int backendPort = proxySettings.GetValue<int>("BackendPort");
    string? proxyKey = proxySettings["SharedKey"];
    if (backendPort is < 1 or > 65535 || proxyKey is not { Length: >= 32 and <= 128 }
        || proxyKey.Any(character => !char.IsAsciiLetterOrDigit(character))
        || !IPAddress.TryParse(proxySettings["PublicIp"], out IPAddress? publicIp)
        || IPAddress.IsLoopback(publicIp))
    {
        throw new InvalidOperationException("Configure the SCADA proxy backend port, public IP and shared key.");
    }

    proxyAccess = new LoopbackProxyAccess(publicIp, proxyKey);
    builder.WebHost.ConfigureKestrel(options =>
    {
        options.Configure(new ConfigurationBuilder().Build());
        options.Listen(IPAddress.Loopback, backendPort);
    });
}
builder.Services.AddSingleton<ScreenPointCache>();
builder.Services.AddSingleton<ScreenContentInterceptor>();
builder.Services.AddDbContext<ScadaDbContext>((services, options) => options.UseNpgsql(localConnectionString)
    .AddInterceptors(services.GetRequiredService<ScreenContentInterceptor>()));
builder.Services.AddScadaControllers();
builder.Services.AddSignalR();
builder.Services.AddSingleton<RealtimeSubscriptions>();
builder.Services.AddSingleton<IRealtimeUpdates, RealtimeUpdates>();
builder.Services.AddAccounts();
builder.Services.AddScoped<AuditStore>();
builder.Services.AddScoped<AuditTargetNames>();
builder.Services.AddSingleton<IAuditLog, AuditLog>();
builder.Services.AddLicensing();
builder.Services.AddScoped<PointActivation>();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<PointBindingService>();
builder.Services.AddScoped<ProtocolPointBindings>();
builder.Services.AddScoped<IPointBindingImportTarget, PointBindingImportTarget>();
builder.Services.AddScoped<PointBindingImports>();
builder.Services.AddScoped<PointReferenceStore>();
builder.Services.AddHostedService<DatabaseStartup>();
// 須在資料庫遷移之後啟動：啟動時要寫入 session.reset 稽核。
builder.Services.AddHostedService<SessionLifecycleWorker>();
builder.Services.AddAcquisition();
builder.Services.AddSingleton<EquipmentControlService>();
builder.Services.AddSingleton<IEquipmentControl>(provider => provider.GetRequiredService<EquipmentControlService>());
builder.Services.AddHostedService(provider => provider.GetRequiredService<EquipmentControlService>());
builder.Services.AddHostedService<EquipmentScheduleWorker>();
builder.Services.AddScoped<ScheduleService>();
builder.Services.AddScoped<EquipmentInterlockSettings>();
builder.Services.AddHostedService<EquipmentInterlockWorker>();
builder.Services.AddCameraStream();
builder.Services.AddHostedService<AlarmWorker>();
builder.Services.AddScoped<AlarmService>();
builder.Services.AddScoped<EnergyUsageService>();
builder.Services.AddScoped<DemandSimulationHistory>();
builder.Services.AddScoped<AcquisitionService>();
builder.Services.AddScoped<GraphicsService>();
builder.Services.AddScoped<SubsystemGraphicsService>();
builder.Services.AddScoped<ScreenSnapshotService>();
builder.Services.AddScoped<ScreenPointService>();
builder.Services.AddScoped<IScreenResolver, PageScreenResolver>();
builder.Services.AddScoped<IScreenResolver, GraphicPageScreenResolver>();
builder.Services.AddScoped<ReliabilityService>();
builder.Services.AddScoped<LicensingService>();
builder.Services.AddScoped<SiteConfigurationService>();
builder.Services.AddScoped<SitePlanService>();
builder.Services.AddScoped<ModbusConfigurationService>();
builder.Services.AddScoped<CommunicationStatusService>();
builder.Services.AddEquipment();

if (generatingOpenApi)
{
    // 只產生 OpenAPI 文件：不啟動任何背景服務（資料庫遷移、採集、警報、控制等），也不開啟連線埠。
    builder.Services.RemoveAll<IHostedService>();
}

WebApplication app = builder.Build();

deploymentAccess.Apply(app, proxyAccess);
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseMiddleware<AuditMiddleware>();
app.UseRateLimiter();
app.UseAuthorization();

app.MapControllers();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}
app.MapHub<RealtimeHub>("/hubs/realtime", options => options.CloseOnAuthenticationExpiration = true);
app.MapFallbackToFile("/graphics/{slug:nonfile?}", "index.html");
app.MapFallbackToFile("/events/{id:guid}", "index.html");
app.MapFallbackToFile("/reliability", "index.html");
app.MapFallbackToFile("/energy/demand", "index.html");
DatabaseStartup.MapDatabaseHealth(app);

await app.RunAsync();
