using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Scada.Server.Modules.Sampling;
using Scada.Server.Modules.CommunicationStatus;
using Scada.Server.Modules.Communication;
using Scada.Server.Modules.DataImport;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using System.Net;
using Scada.Server.Api;
using Scada.Server.Database;
using Scada.Server.Hosting;
using Scada.Server.Deployment;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Cameras;
using Scada.Server.Modules.EditLocks;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.ConfigVersions;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.HistoryRetention;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.PointTrends;
using Scada.Server.Modules.Reports;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Site;
using Scada.Server.Modules.SystemHost;

// 開機工作只啟動服務，不建立網站也不需要資料庫設定
if (args is ["setup", "start-at-boot"])
{
    Environment.ExitCode = StartAtBootCommand.Run();
    return;
}

WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = WindowsServiceHelpers.IsWindowsService() ? AppContext.BaseDirectory : null
});
LoggingDefaults.AddTo(builder.Configuration);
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
builder.Services.AddDbContext<ScadaDbContext>((services, options) => options.UseNpgsql(localConnectionString)
    .AddInterceptors(services.GetRequiredService<ScreenContentInterceptor>()));
// 固定名稱，安裝路徑改變後仍解得開已保存的攝影機密碼；安裝時可指定金鑰資料夾
IDataProtectionBuilder dataProtection = builder.Services.AddDataProtection().SetApplicationName("SCADA");
if (builder.Configuration["DataProtection:KeysPath"] is { Length: > 0 } keysPath)
{
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
    if (OperatingSystem.IsWindows())
    {
        dataProtection.ProtectKeysWithDpapi(protectToLocalMachine: true);
    }
}

builder.Services.AddScadaControllers();
builder.Services.AddSignalR();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddWebFileCompression();
// 背景服務依註冊順序啟動：資料庫遷移須最先，其後各模組的背景服務才能使用資料表。
builder.Services.AddHostedService<DatabaseStartup>();
builder.Services.AddRealtime();
builder.Services.AddScreens();
builder.Services.AddAccounts();
builder.Services.AddAudit();
builder.Services.AddLicensing(builder.Configuration);
builder.Services.AddPoints();
builder.Services.AddCommunication();
builder.Services.AddModbus();
builder.Services.AddBacnet();
builder.Services.AddSampling();
builder.Services.AddDataImport();
builder.Services.AddCommunicationStatus();
builder.Services.AddEquipmentControl();
builder.Services.AddGraphics();
builder.Services.AddCameras();
builder.Services.AddAlarms();
builder.Services.AddEnergy();
builder.Services.AddConfigVersions();
builder.Services.AddReliability();
builder.Services.AddHistoryRetention();
builder.Services.AddPointTrends();
builder.Services.AddReports();
builder.Services.AddSite();
builder.Services.AddSingleton(deploymentAccess);
builder.Services.AddSystemHost(builder.Configuration);
builder.Services.AddEditLocks();
builder.Services.AddEquipment();

if (generatingOpenApi)
{
    // 只產生 OpenAPI 文件：不啟動任何背景服務（資料庫遷移、採集、警報、控制等），也不開啟連線埠。
    builder.Services.RemoveAll<IHostedService>();
}

WebApplication app = builder.Build();

app.UseSecurityHeaders();
deploymentAccess.Apply(app, proxyAccess);
app.UseDefaultFiles();
StaticFileOptions webFiles = new()
{
    // 首頁每次確認有沒有新版，更新後不會沿用舊畫面；assets 的檔名含內容雜湊，可長期快取
    OnPrepareResponse = file => file.Context.Response.Headers.CacheControl =
        file.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache"
};
app.UseWebFileCompression();
app.UseStaticFiles(webFiles);
app.UseAuthentication();
app.UseMiddleware<VisitorMiddleware>();
app.UseMiddleware<AuditMiddleware>();
app.UseRateLimiter();
app.UseAuthorization();

app.MapControllers();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}
app.MapHub<RealtimeHub>("/hubs/realtime", options => options.CloseOnAuthenticationExpiration = true);
// 畫面網址由前端路由處理：直接開啟或重新整理時回傳首頁。其他網址（含不存在的 API）仍為 404。
string[] clientPages =
[
    "/login", "/change-password", "/icons", "/monitoring/{*path:nonfile}", "/engineering/{*path:nonfile}",
    "/graphics/{slug:nonfile?}", "/events/{id:guid}", "/reliability", "/energy/demand",
];
foreach (string page in clientPages)
{
    app.MapFallbackToFile(page, "index.html", webFiles);
}
DatabaseStartup.MapDatabaseHealth(app);

await app.RunAsync();
