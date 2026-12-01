using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Scada")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Scada before starting SCADA.");
builder.Services.AddSingleton<NpgsqlDataSource>(_ => NpgsqlDataSource.Create(connectionString));
builder.Services.AddAccounts();

var app = builder.Build();
await app.InitializeDatabaseAsync(AccountService.SeedAsync);

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

app.MapAccounts();
app.MapDatabaseHealth();

await app.RunAsync();
