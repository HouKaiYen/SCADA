using Scada.Server.Api;
using Microsoft.AspNetCore.Authentication.Cookies;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.SignIn;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts;

internal static class AccountsModule
{
    internal const string Control = "equipment-control";
    internal const string Import = "point-import";
    internal const string Engineer = AccountRoles.Engineer;
    internal const string Administrator = AccountRoles.Administrator;
    internal const string CredentialRequests = "credential-requests";
    internal const string InitialPasswordSession = "scada-initial-password";
    internal const string SessionExpiredCode = "sessionExpired";
    internal const string SessionCookie = "__Host-scada-session";

    public static void AddAccounts(this IServiceCollection services)
    {
        services.AddScoped<AccountService>();
        services.AddScoped<RoleAccess>();
        services.AddScoped<RoleService>();
        services.AddSingleton(provider => new AccountSessions(provider.GetRequiredService<TimeProvider>(),
            provider.GetRequiredService<IAuditLog>(),
            AccountSessions.LifetimeFrom(provider.GetRequiredService<IConfiguration>()["Accounts:SessionLifetimeSeconds"])));
        services.AddScoped<IAccountStore, EfAccountStore>();
        // 須在資料庫遷移（DatabaseStartup）之後啟動：啟動時要寫入 session.reset 稽核。
        services.AddHostedService<SessionLifecycleWorker>();
        services.AddCredentialRateLimit();
        services.AddScoped<AccountSignIn>();
        services.AddScoped<SessionCookieEvents>();
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.Cookie.Name = SessionCookie;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            // 期限由 AccountSessions 判斷（到期後開著的畫面仍可查看），Cookie 本身不能先失效。
            options.ExpireTimeSpan = TimeSpan.FromDays(365);
            options.SlidingExpiration = false;
            options.EventsType = typeof(SessionCookieEvents);
        });
        services.AddAuthorizationBuilder()
            .AddPolicy(Control, policy => policy.RequireRole(Engineer, Administrator, "operator"))
            .AddPolicy(Import, policy => policy.RequireRole(Engineer));
    }
}
