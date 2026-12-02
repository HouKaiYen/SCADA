using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Api;
using Scada.Server.Database;
using Scada.Server.Deployment;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;
using Scada.Server.Modules.Realtime;

WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = WindowsServiceHelpers.IsWindowsService() ? AppContext.BaseDirectory : null
});
builder.Services.AddWindowsService(options => options.ServiceName = "SCADA");
string connectionString = builder.Configuration.GetConnectionString("Scada")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Scada before starting SCADA.");
string localConnectionString = DeploymentAccess.RequireLocalDatabase(connectionString);
DeploymentAccess deploymentAccess = new(builder.Configuration.GetSection("Deployment:AllowedNetworks")
    .GetChildren().Select(setting => setting.Value));
builder.Services.AddDbContext<ScadaDbContext>(options => options.UseNpgsql(localConnectionString));
builder.Services.AddScadaControllers();
builder.Services.AddSignalR();
builder.Services.AddSingleton<IRealtimeUpdates, RealtimeUpdates>();
builder.Services.AddAccounts();
builder.Services.AddScoped<AuditQueries>();
builder.Services.AddLicensing();
builder.Services.AddScoped<PointActivation>();
builder.Services.AddHostedService<DatabaseStartup>();
builder.Services.AddAcquisition();
builder.Services.AddSingleton<EquipmentControlService>();
builder.Services.AddSingleton<IEquipmentControl>(provider => provider.GetRequiredService<EquipmentControlService>());
builder.Services.AddHostedService(provider => provider.GetRequiredService<EquipmentControlService>());
builder.Services.AddHostedService<EquipmentScheduleWorker>();
builder.Services.AddScoped<EquipmentInterlockSettings>();
builder.Services.AddHostedService<EquipmentInterlockWorker>();
builder.Services.AddCameraStream();
builder.Services.AddHostedService<AlarmMonitor>();
builder.Services.AddScoped<AlarmApiService>();
builder.Services.AddScoped<EnergyUsageService>();
builder.Services.AddScoped<DemandSimulationHistory>();
builder.Services.AddScoped<AcquisitionApiService>();
builder.Services.AddScoped<GraphicsApiService>();
builder.Services.AddScoped<ReliabilityApiService>();
builder.Services.AddScoped<LicensingService>();

WebApplication app = builder.Build();

deploymentAccess.Apply(app);
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseMiddleware<AuditMiddleware>();
app.UseRateLimiter();
app.UseAuthorization();

app.MapControllers();
app.MapHub<RealtimeHub>("/hubs/realtime", options => options.CloseOnAuthenticationExpiration = true);
app.MapFallbackToFile("/graphics/{slug:nonfile?}", "index.html");
app.MapFallbackToFile("/events/{id:guid}", "index.html");
app.MapFallbackToFile("/reliability", "index.html");
DatabaseStartup.MapDatabaseHealth(app);

await app.RunAsync();
