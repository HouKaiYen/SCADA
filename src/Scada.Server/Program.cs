using Microsoft.Extensions.Hosting.WindowsServices;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;

WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = WindowsServiceHelpers.IsWindowsService() ? AppContext.BaseDirectory : null
});
builder.Services.AddWindowsService(options => options.ServiceName = "SCADA");
string connectionString = builder.Configuration.GetConnectionString("Scada")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Scada before starting SCADA.");
builder.Services.AddSingleton<NpgsqlDataSource>(_ => NpgsqlDataSource.Create(connectionString));
builder.Services.AddAccounts();
builder.Services.AddLicensing();
builder.Services.AddScoped<PointActivation>();
builder.Services.AddDatabaseStartup(AccountService.SeedAsync);

WebApplication app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

app.MapAccounts();
app.MapLicensing();
app.MapPointActivation();
app.MapDatabaseHealth();

await app.RunAsync();
