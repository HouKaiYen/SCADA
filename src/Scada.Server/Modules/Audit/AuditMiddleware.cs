using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

internal sealed class AuditMiddleware(RequestDelegate next, IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<AuditMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        AuditedOperationAttribute? operation = context.GetEndpoint()?.Metadata.GetMetadata<AuditedOperationAttribute>();
        if (operation is null)
        {
            await next(context);
            return;
        }

        string actor = context.User.Identity?.Name ?? "anonymous";
        string? target = Guid.TryParse(context.Request.RouteValues["id"]?.ToString(), out Guid id)
            ? id.ToString() : operation.Target;
        int status = StatusCodes.Status500InternalServerError;
        try
        {
            await next(context);
            status = context.Response.StatusCode;
        }
        finally
        {
            try
            {
                using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(3));
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
                database.Add(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(), actor, operation.Operation, target, status));
                await database.SaveChangesAsync(timeout.Token);
            }
            catch (Exception error)
            {
                logger.LogError(error, "Could not persist audit event for {Operation}.", operation.Operation);
            }
        }
    }
}
