using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Points;

[Controller]
[Route("api/points/activation")]
[Authorize(Policy = AccountsModule.Import)]
internal sealed class PointActivationController(PointActivation activation) : ControllerBase
{
    internal sealed record ActivationRequest(Guid[]? PointIds, bool? Enabled);

    [HttpPost]
    [AuditedOperation("point.activation", "point-batch")]
    public async Task<IResult> ActivateAsync([FromBody] ActivationRequest request, CancellationToken cancellationToken)
    {
        if (request.PointIds is not { Length: > 0 and <= 10000 } || request.Enabled is not { } enabled)
        {
            return Results.BadRequest();
        }

        Guid[] ids = request.PointIds.Distinct().ToArray();
        return await activation.ApplyAsync(ids, enabled, cancellationToken) switch
        {
            PointActivation.Outcome.Applied => Results.Ok(),
            PointActivation.Outcome.UnknownPoint => Results.NotFound(),
            PointActivation.Outcome.CapacityExceeded => Results.Conflict(new { error = "Point license capacity exceeded." }),
            _ => throw new InvalidOperationException("Unexpected point activation result.")
        };
    }
}
