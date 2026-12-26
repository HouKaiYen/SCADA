using System.Globalization;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Audit;

/// <summary>
/// 紀錄匯出的稽核：檔案由畫面產生，產生前先在這裡記下內容、格式與筆數；記不下來就回報失敗，畫面不匯出。
/// 沒有標示可供查看或訪客使用，登入到期後與訪客都不能匯出。
/// </summary>
[Controller]
[Authorize]
[Route("api/exports")]
internal sealed partial class ExportsController(ScadaDbContext database, TimeProvider clock, ILogger<ExportsController> logger)
    : ControllerBase
{
    private const string Operation = "record.export";
    private const int MaxRows = 100_000;

    private sealed record ExportedContent(string Name, bool EngineerOnly = false);

    private static readonly Dictionary<string, ExportedContent> Contents = new(StringComparer.Ordinal)
    {
        ["operation-log"] = new("操作紀錄"),
        ["control-conflicts"] = new("控制衝突"),
        ["value-records"] = new("數值清單"),
        ["value-trend"] = new("數值曲線"),
        ["login-records"] = new("登入紀錄", EngineerOnly: true),
        ["config-records"] = new("設定變更紀錄", EngineerOnly: true),
        ["alarm-history"] = new("警報歷史"),
        ["management-report"] = new("管理報表"),
    };

    private static readonly Dictionary<string, string> Formats = new(StringComparer.Ordinal)
    {
        ["xlsx"] = "Excel",
        ["csv"] = "CSV",
        ["json"] = "JSON",
    };

    internal sealed record ExportRequest(string? Content, string? Format,
        [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? Rows);

    [HttpPost]
    [AuditedOperation(Operation, DeniedOnly = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IResult> CreateAsync([FromBody] ExportRequest? request, CancellationToken token)
    {
        if (!ModelState.IsValid || request is not { Content: { } code, Format: { } format, Rows: int rows }
            || !Contents.TryGetValue(code, out ExportedContent? content) || !Formats.TryGetValue(format, out string? formatName)
            || rows is < 1 or > MaxRows)
        {
            return Results.BadRequest();
        }

        if (content.EngineerOnly && !User.IsInRole(AccountsModule.Engineer))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        // 不交給中介層記錄：那裡寫入失敗只記錄日誌，這裡必須讓畫面知道沒有記成。
        database.Add(new AuditEvent(Guid.NewGuid(), clock.GetUtcNow(),
            AuditRequestDetails.ChooseActor(null, User.Identity?.Name), Operation, code, StatusCodes.Status204NoContent,
            AuditRequestDetails.SourceIpOf(HttpContext),
            AuditRequestDetails.LimitUserAgent(Request.Headers.UserAgent.ToString()))
        {
            TargetName = string.Create(CultureInfo.InvariantCulture, $"{content.Name}、{formatName}、{rows} 筆"),
        });
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException error)
        {
            LogRecordFailed(logger, error);
            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        }

        return Results.NoContent();
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not record an export; the export was refused.")]
    private static partial void LogRecordFailed(ILogger logger, Exception error);
}
