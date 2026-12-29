using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Scada.Server.Modules.Audit;

/// <summary>
/// 紀錄匯出的稽核：檔案由畫面產生，產生前先在這裡記下內容、格式與筆數；記不下來就回報失敗，畫面不匯出。
/// 沒有標示可供查看或訪客使用，登入到期後與訪客都不能匯出。
/// </summary>
[Controller]
[Authorize]
[Route("api/exports")]
internal sealed class ExportController(ExportService audit) : ControllerBase
{
    internal sealed record ExportRequest(string? Content, string? Format,
        [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? Rows);

    [HttpPost]
    [AuditedOperation(ExportService.Operation, DeniedOnly = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IResult> CreateAsync([FromBody] ExportRequest? request, CancellationToken token)
    {
        if (!ModelState.IsValid || request is null)
        {
            return Results.BadRequest();
        }

        ExportResult result = await audit.RecordAsync(request.Content, request.Format, request.Rows, User,
            AuditRequestDetails.SourceIpOf(HttpContext),
            AuditRequestDetails.LimitUserAgent(Request.Headers.UserAgent.ToString()), token);
        return result switch
        {
            ExportResult.Recorded => Results.NoContent(),
            ExportResult.Invalid => Results.BadRequest(),
            ExportResult.Forbidden => Results.StatusCode(StatusCodes.Status403Forbidden),
            _ => Results.StatusCode(StatusCodes.Status503ServiceUnavailable),
        };
    }
}
