using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Api;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Route("api/points")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class PointActivationController(PointActivation activation) : ControllerBase
{
    internal sealed record ActivationRequest(Guid[]? PointIds, bool? Enabled);

    [HttpPatch]
    [AuditedOperation("point.activation", "point-batch")]
    public async Task<IResult> ActivateAsync([FromBody] ActivationRequest request, CancellationToken cancellationToken)
    {
        if (request.PointIds is not { Length: > 0 and <= 10000 } || request.Enabled is not { } enabled)
        {
            return Results.BadRequest();
        }

        Guid[] ids = request.PointIds.Distinct().ToArray();
        OperationResult result = await activation.ApplyAsync(ids, enabled, cancellationToken);
        return result.Status == OperationStatus.Applied ? Results.Ok() : await Task.FromResult(result).ToHttpAsync();
    }
}
