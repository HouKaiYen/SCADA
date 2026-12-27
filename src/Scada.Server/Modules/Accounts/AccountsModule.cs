using Scada.Server.Api;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Scada.Server.Modules.Accounts.Roles;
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
    private const string SessionExpiredKey = "scada-session-expired";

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
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(CredentialRequests, context =>
                RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 20,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                    }));
            options.OnRejected = async (context, cancellationToken) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out TimeSpan retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Max(1, Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                }
                // 速率限制發生在動作之前，登入動作來不及記下輸入的帳號，這裡補上讓被拒絕的嘗試也能追查。
                if (context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<AuditedOperationAttribute>()?.Operation == "session.create")
                {
                    context.HttpContext.Items[AuditRequestDetails.LoginNameKey] =
                        await AuditRequestDetails.ReadLoginNameAsync(context.HttpContext.Request, cancellationToken);
                }
            };
        });
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.Cookie.Name = SessionCookie;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            // 期限由 AccountSessions 判斷（到期後開著的畫面仍可查看），Cookie 本身不能先失效。
            options.ExpireTimeSpan = TimeSpan.FromDays(365);
            options.SlidingExpiration = false;
            options.Events.OnValidatePrincipal = async context =>
            {
                if (context.Principal is not { Identity: ClaimsIdentity { Name: string username } identity } principal)
                {
                    context.RejectPrincipal();
                    return;
                }
                AccountSessions sessions = context.HttpContext.RequestServices.GetRequiredService<AccountSessions>();
                SessionState state = sessions.StateOf(principal);
                // 僅供查看的工作階段在沒有標示的端點上等同未登入。
                if (state == SessionState.Ended || (state == SessionState.ViewOnly
                    && context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<AllowViewingAttribute>() is null))
                {
                    context.HttpContext.Items[SessionExpiredKey] = sessions.IsPastExpiry(principal);
                    context.RejectPrincipal();
                    return;
                }
                IAccountStore accounts = context.HttpContext.RequestServices.GetRequiredService<IAccountStore>();
                StoredAccount? account = await accounts.FindAsync(username, context.HttpContext.RequestAborted);
                if (account is null || (principal.HasClaim(InitialPasswordSession, "true") && !account.MustChange))
                {
                    // 帳號被移除或初始密碼已更換：舊工作階段被伺服器撤銷，記錄原因。
                    await sessions.EndAsync(principal,
                        account is null ? "account-removed" : "initial-password-changed", context.HttpContext.RequestAborted);
                    context.RejectPrincipal();
                    return;
                }

                if (!principal.IsInRole(account.Role))
                {
                    foreach (Claim claim in identity.FindAll(identity.RoleClaimType).ToArray())
                    {
                        identity.RemoveClaim(claim);
                    }
                    identity.AddClaim(new Claim(identity.RoleClaimType, account.Role));
                }
            };
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return context.HttpContext.Items[SessionExpiredKey] is true
                    ? context.Response.WriteAsJsonAsync(new { code = SessionExpiredCode })
                    : Task.CompletedTask;
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return Task.CompletedTask;
            };
        });
        services.AddAuthorizationBuilder()
            .AddPolicy(Control, policy => policy.RequireRole(Engineer, Administrator, "operator"))
            .AddPolicy(Import, policy => policy.RequireRole(Engineer));
    }
}
