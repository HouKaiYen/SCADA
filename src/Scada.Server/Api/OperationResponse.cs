using Scada.Server.Modules;

namespace Scada.Server.Api;

internal static class OperationResponse
{
    public static async Task<IResult> ToHttpAsync(this Task<OperationResult> operation)
    {
        OperationResult result = await operation;
        return result.Status switch
        {
            OperationStatus.Completed => Results.Ok(result.Data),
            OperationStatus.Created => Results.Json(result.Data, statusCode: StatusCodes.Status201Created),
            OperationStatus.Invalid => result.Data is null ? Results.BadRequest() : Results.BadRequest(result.Data),
            OperationStatus.Missing => Results.NotFound(),
            OperationStatus.Conflict => Results.Conflict(),
            OperationStatus.Applied => Results.NoContent(),
            _ => throw new InvalidOperationException("Unexpected module operation status.")
        };
    }
}
