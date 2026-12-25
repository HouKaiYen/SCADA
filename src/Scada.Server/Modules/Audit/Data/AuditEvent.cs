namespace Scada.Server.Modules.Audit;

internal sealed record AuditEvent(Guid Id, DateTimeOffset OccurredAt, string Actor, string Operation, string? Target,
    int StatusCode, string? SourceIp = null, string? UserAgent = null)
{
    public const int NameLength = 256;
    public const int SummaryLength = 512;

    /// <summary>操作當時的對象名稱，只在對象已刪除時顯示；舊紀錄沒有。</summary>
    public string? TargetName { get; init; }

    /// <summary>變更摘要，例如排程時間「08:00 → 07:30」。</summary>
    public string? Summary { get; init; }
}
