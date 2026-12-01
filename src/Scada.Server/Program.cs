using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Scada")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Scada before starting SCADA.");
builder.Services.AddSingleton<NpgsqlDataSource>(_ => NpgsqlDataSource.Create(connectionString));
builder.Services.AddAccounts();
builder.Services.AddLicensing();
builder.Services.AddScoped<PointActivation>();

var app = builder.Build();
await app.InitializeDatabaseAsync(AccountService.SeedAsync);

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

app.MapAccounts();
app.MapLicensing();
app.MapPointActivation();
app.MapDatabaseHealth();

await app.RunAsync();
