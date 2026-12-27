using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Accounts.SignIn;

/// <summary>帳號密碼相關請求依來源位址限制次數，避免猜密碼。</summary>
internal static class CredentialRateLimit
{
    public static void AddCredentialRateLimit(this IServiceCollection services)
    {
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(AccountsModule.CredentialRequests, context =>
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
    }
}
