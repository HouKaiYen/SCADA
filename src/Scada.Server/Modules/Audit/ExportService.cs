using Scada.Server.Api;
using System.Globalization;
using System.Security.Claims;
using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

internal enum ExportResult { Recorded, Invalid, Forbidden, Unrecorded }

/// <summary>
/// 匯出的稽核：可匯出的內容與格式、誰能匯出、筆數上限，以及寫入紀錄。
/// 與 <see cref="AuditLog"/> 不同，寫入失敗要讓呼叫端知道：沒有留下紀錄就不能匯出。
/// </summary>
internal sealed partial class ExportService(ScadaDbContext database, TimeProvider clock, ILogger<ExportService> logger)
{
    internal const string Operation = "record.export";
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

    public async Task<ExportResult> RecordAsync(string? code, string? format, int? rows, ClaimsPrincipal user,
        string? sourceIp, string? userAgent, CancellationToken token)
    {
        if (code is null || format is null || rows is not int count
            || !Contents.TryGetValue(code, out ExportedContent? content) || !Formats.TryGetValue(format, out string? formatName)
            || count is < 1 or > MaxRows)
        {
            return ExportResult.Invalid;
        }

        if (content.EngineerOnly && !user.IsInRole(AccountRoles.Engineer))
        {
            return ExportResult.Forbidden;
        }

        // 不交給中介層記錄：那裡寫入失敗只記錄日誌，這裡必須讓畫面知道沒有記成。
        AuditEvent entry = new(Guid.NewGuid(), clock.GetUtcNow(), AuditRequestDetails.ChooseActor(null, user.Identity?.Name),
            Operation, code, StatusCodes.Status204NoContent, sourceIp, userAgent)
        {
            TargetName = string.Create(CultureInfo.InvariantCulture, $"{content.Name}、{formatName}、{count} 筆"),
        };
        try
        {
            database.Add(entry);
            await database.SaveChangesAsync(token);
            return ExportResult.Recorded;
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            LogRecordFailed(logger, error);
            return ExportResult.Unrecorded;
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not record an export; the export was refused.")]
    private static partial void LogRecordFailed(ILogger logger, Exception error);
}
