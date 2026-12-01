using Scada.Server.Database;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Scada.Server.Modules.Accounts;

internal static class AccountsModule
{
    internal const string Control = "equipment-control";
    internal const string Import = "point-import";
    internal const string Administrator = "administrator";

    public static Task SeedAsync(NpgsqlConnection connection, NpgsqlTransaction transaction) =>
        AccountBootstrap.SeedAsync(connection, transaction, AccountService.HashInitialPassword());

    public static void AddAccounts(this IServiceCollection services)
    {
        services.AddDbContext<ScadaDbContext>((provider, options) =>
            options.UseNpgsql(provider.GetRequiredService<NpgsqlDataSource>()));
        services.AddScoped<AccountService>();
        services.AddScoped<IAccountStore, EfAccountStore>();
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.Cookie.Name = "__Host-scada-session";
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = false;
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });
        services.AddAuthorizationBuilder()
            .AddPolicy(Control, policy => policy.RequireRole(Administrator, "operator"))
            .AddPolicy(Import, policy => policy.RequireRole(Administrator, "engineer"));
    }
}
