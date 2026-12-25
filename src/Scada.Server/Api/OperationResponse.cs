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
            OperationStatus.Invalid => result.Data is ValidationFailure failure ? Validation(failure) : Results.BadRequest(),
            OperationStatus.Missing => Results.NotFound(),
            OperationStatus.Conflict => result.Data is ConflictInfo conflict ? Conflict(conflict) : Results.Conflict(),
            OperationStatus.Applied => Results.NoContent(),
            _ => throw new InvalidOperationException("Unexpected module operation status.")
        };
    }

    /// <summary>400：application/problem+json，errors 為欄位路徑對應訊息。</summary>
    public static IResult Validation(ValidationFailure failure) => Results.ValidationProblem(failure.ToDictionary(),
        title: "內容不符合規則",
        extensions: failure.Details is null ? null : new Dictionary<string, object?> { ["details"] = failure.Details });

    /// <summary>409：application/problem+json，帶 code 與可直接顯示的說明。</summary>
    public static IResult Conflict(ConflictInfo conflict)
    {
        Dictionary<string, object?> extensions = new() { ["code"] = conflict.Code };
        if (conflict.Users is not null)
        {
            extensions["users"] = conflict.Users;
        }
        if (conflict.Equipment is not null)
        {
            extensions["equipment"] = conflict.Equipment;
        }
        if (conflict.Layouts is not null)
        {
            extensions["layouts"] = conflict.Layouts;
        }
        return Results.Problem(detail: conflict.Message, statusCode: StatusCodes.Status409Conflict, title: "發生衝突",
            extensions: extensions);
    }
}
