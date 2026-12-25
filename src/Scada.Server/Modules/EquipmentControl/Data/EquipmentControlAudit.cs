namespace Scada.Server.Modules.EquipmentControl;

/// <summary>控制紀錄的未執行或失敗原因代碼。</summary>
internal static class ControlReasons
{
    public const string Holiday = "holiday", InvalidTarget = "invalidTarget", Forbidden = "forbidden",
        Superseded = "superseded", WriteFailed = "writeFailed", TimedOut = "timedOut",
        Missed = "missed", InputUnavailable = "inputUnavailable", Oscillation = "oscillation", OutOfRange = "outOfRange",
        Paused = "paused", NoRules = "noRules", NotReleasable = "notReleasable",
        TrialEnded = "trialEnded";
}

internal sealed record EquipmentControlAudit(
    Guid Id, Guid PointId, string Actor, string Source, double Value, DateTimeOffset AcceptedAt)
{
    /// <summary>
    /// 對象種類：control 為設備控制，arming 為點位警報開關，rule 為連動規則本身的紀錄（PointId 為規則識別碼），
    /// button、group 為按下虛擬按鍵、套用控制群組的紀錄（PointId 為按鍵或群組識別碼），
    /// release 為交還設備自動控制（Value 固定 0，沒有意義）。
    /// </summary>
    public string TargetKind { get; init; } = "control";
    /// <summary>來源名稱：手動為操作帳號，排程為排程名稱，連動為規則名稱。</summary>
    public string? SourceName { get; init; }
    /// <summary>送出命令的排程；非排程命令為 null。</summary>
    public Guid? ScheduleId { get; init; }
    public DateTimeOffset? ExecutedAt { get; set; }
    public string Outcome { get; set; } = "pending";
    public string? Feedback { get; set; }
    public double? ObservedValue { get; set; }
    /// <summary>未執行或失敗原因（<see cref="ControlReasons"/>）；成功為 null。</summary>
    public string? Reason { get; set; }
    /// <summary>紀錄動作的文字，或未執行原因的補充說明。</summary>
    public string? Detail { get; init; }
    /// <summary>之後以不同值覆蓋本命令的指令。</summary>
    public Guid? OverriddenById { get; set; }
}
