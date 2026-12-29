using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

internal sealed partial class AuditMiddleware(RequestDelegate next, IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<AuditMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        AuditedOperationAttribute? operation = context.GetEndpoint()?.Metadata.GetMetadata<AuditedOperationAttribute>();
        string? target = Guid.TryParse(context.Request.RouteValues["id"]?.ToString(), out Guid id)
            ? id.ToString() : operation?.Target
            ?? Limit(context.Request.RouteValues["username"]?.ToString()?.ToLowerInvariant(), 64);
        // 刪除後就查不到名稱，因此在執行前先取
        string? targetName = operation is null ? null : await CurrentNameAsync(operation.Operation, target);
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
            if (name is not null && (operation?.DeniedOnly != true
                || status is StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden))
            {
                string actor = AuditRequestDetails.ChooseActor(context.Items[AuditRequestDetails.LoginNameKey] as string,
                    context.User.Identity?.Name);
                bool succeeded = status is >= 200 and < 300;
                bool identified = context.Items[AuditedOperationAttribute.TargetKey] is Guid;
                if (identified || context.Items[AuditedOperationAttribute.TargetKey] is string)
                {
                    target = Limit(context.Items[AuditedOperationAttribute.TargetKey]!.ToString(), 64);
                }
                // 新增的對象與請求內容指定的對象，執行後才知道名稱
                targetName ??= succeeded || identified ? await CurrentNameAsync(name, target) : null;
                await Persist(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), actor, name, target, status,
                    AuditRequestDetails.SourceIpOf(context),
                    AuditRequestDetails.LimitUserAgent(context.Request.Headers.UserAgent.ToString()))
                {
                    TargetName = Limit(targetName, AuditEvent.NameLength),
                    Summary = succeeded ? Limit(context.Items[AuditedOperationAttribute.SummaryKey] as string, AuditEvent.SummaryLength) : null
                });
            }
        }
    }

    private static string? Limit(string? text, int length) => text?.Length > length ? text[..length] : text;

    /// <summary>查不到名稱只影響紀錄內容，不影響請求。</summary>
    private async Task<string?> CurrentNameAsync(string operation, string? target)
    {
        if (AuditTargetNames.KindOf(operation) is null)
        {
            return null;
        }
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(3));
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<AuditTargetNames>().CurrentAsync(operation, target, timeout.Token);
        }
        catch (Exception error)
        {
            LogNameFailed(logger, error, operation);
            return null;
        }
    }

    private async Task Persist(AuditEvent entry)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(3));
            await using AsyncServiceScope scope = scopes.CreateAsyncScope();
            ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
            database.Add(entry);
            await database.SaveChangesAsync(timeout.Token);
        }
        catch (Exception error)
        {
            LogPersistFailed(logger, error, entry.Operation);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not persist audit event for {Operation}.")]
    private static partial void LogPersistFailed(ILogger logger, Exception error, string operation);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not read the audit target name for {Operation}.")]
    private static partial void LogNameFailed(ILogger logger, Exception error, string operation);
}
