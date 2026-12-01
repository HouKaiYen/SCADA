using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using System.Globalization;
using System.Threading.RateLimiting;

namespace Scada.Server.Modules.Accounts;

internal static class AccountsModule
{
    internal const string Control = "equipment-control";
    internal const string Import = "point-import";
    internal const string Administrator = "administrator";
    internal const string CredentialRequests = "credential-requests";
    internal const string InitialPasswordSession = "scada-initial-password";

    public static void AddAccounts(this IServiceCollection services)
    {
        services.AddScoped<AccountService>();
        services.AddScoped<IAccountStore, EfAccountStore>();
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
            options.OnRejected = (context, _) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out TimeSpan retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Max(1, Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                }
                return ValueTask.CompletedTask;
            };
        });
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.Cookie.Name = "__Host-scada-session";
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = false;
            options.Events.OnValidatePrincipal = async context =>
            {
                if (context.Principal?.HasClaim(InitialPasswordSession, "true") != true)
                {
                    return;
                }
                string username = context.Principal.Identity!.Name!;
                IAccountStore accounts = context.HttpContext.RequestServices.GetRequiredService<IAccountStore>();
                StoredAccount? account = await accounts.FindAsync(username, context.HttpContext.RequestAborted);
                if (account is not { MustChange: true })
                {
                    context.RejectPrincipal();
                }
            };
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
