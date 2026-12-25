namespace Scada.Server.Modules.Energy;

/// <summary>一次卸載或復歸。</summary>
internal sealed class DemandSheddingEvent
{
    public Guid Id { get; init; }
    public int Stage { get; init; }
    public required string Direction { get; init; }
    public DateTime OccurredAt { get; init; }
    public double? DemandKw { get; init; }
}

/// <summary>卸載或復歸對一台設備的處理；送出前先以 pending 保存，重新啟動後不重送。</summary>
internal sealed class DemandSheddingCommand
{
    public const string Pending = "pending";
    public const string Written = "written";
    public const string Failed = "failed";
    public const string Skipped = "skipped";

    public Guid EventId { get; init; }
    public Guid EquipmentId { get; init; }
    public required string EquipmentName { get; init; }
    public int Position { get; init; }
    public Guid? PointId { get; init; }

    /// <summary>送出前設備是否在運轉；null 代表讀不到。</summary>
    public bool? RunningBefore { get; init; }

    public required string Result { get; set; }
    public string? Reason { get; set; }
    public string? Feedback { get; set; }
}

/// <summary>目前已卸載的階段。</summary>
internal sealed class DemandSheddingActiveStage
{
    public int Stage { get; init; }
    public Guid EventId { get; init; }
}
