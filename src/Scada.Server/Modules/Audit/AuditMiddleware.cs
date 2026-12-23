using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

internal sealed partial class AuditMiddleware(RequestDelegate next, IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<AuditMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        AuditedOperationAttribute? operation = context.GetEndpoint()?.Metadata.GetMetadata<AuditedOperationAttribute>();
        string? target = Guid.TryParse(context.Request.RouteValues["id"]?.ToString(), out Guid id)
            ? id.ToString() : operation?.Target;
        int status = StatusCodes.Status500InternalServerError;
        try
        {
            await next(context);
            status = context.Response.StatusCode;
        }
        finally
        {
            // 動作內才能判斷操作名稱時（例如同一路由的一般取得與接手、啟用與停用），由動作寫入 Items 覆寫；未執行到動作（如 401）則用屬性的預設名稱。
            string? name = context.Items[AuditedOperationAttribute.RuntimeOperationKey] as string ?? operation?.Operation;
            if (name is not null)
            {
                string actor = AuditRequestDetails.ChooseActor(context.Items[AuditRequestDetails.LoginNameKey] as string,
                    context.User.Identity?.Name);
                await Persist(name, actor, target, status, SourceIpOf(context),
                    AuditRequestDetails.LimitUserAgent(context.Request.Headers.UserAgent.ToString()));
            }
        }
    }

    // 只用連線的遠端位址，不採信用戶端自帶的 X-Forwarded-For。
    private static string? SourceIpOf(HttpContext context) =>
        context.Connection.RemoteIpAddress is { } address
            ? (address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address).ToString() : null;

    private async Task Persist(string operation, string actor, string? target, int status, string? sourceIp, string? userAgent)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(3));
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
            database.Add(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), actor, operation, target, status, sourceIp, userAgent));
            await database.SaveChangesAsync(timeout.Token);
        }
        catch (Exception error)
        {
            LogPersistFailed(logger, error, operation);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not persist audit event for {Operation}.")]
    private static partial void LogPersistFailed(ILogger logger, Exception error, string operation);
}
