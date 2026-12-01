using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Points;

internal static class PointActivationEndpoints
{
    public static void MapPointActivation(this WebApplication app)
    {
        app.MapPost("/api/points/activation", async (
            ActivationRequest request, PointActivation activation, CancellationToken cancellationToken) =>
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
        }).RequireAuthorization(AccountsModule.Import);
    }

    private sealed record ActivationRequest(Guid[]? PointIds, bool? Enabled);
}
