namespace Scada.Server.Modules.Energy;

/// <summary>全案場唯一的需量卸載共用設定。</summary>
internal sealed class DemandSheddingSettings
{
    public const short SiteId = 1;
    public const int DefaultSampleIntervalSec = 5;

    public short Id { get; init; } = SiteId;
    public int Revision { get; set; }
    public bool Enabled { get; set; }
    public int StageCount { get; set; } = 3;
    public Guid? SourceEquipmentId { get; set; }
    public Guid? SourceVirtualMeterId { get; set; }
    public double? ContractKw { get; set; }
    public double? ThresholdKw { get; set; }
    public int? DelaySec { get; set; }
    public double? RestoreBelowKw { get; set; }
    public int? RestoreDelaySec { get; set; }

    /// <summary>每隔幾秒依需量判斷一次。</summary>
    public int SampleIntervalSec { get; set; } = DefaultSampleIntervalSec;

    /// <summary>由舊版設定遷移而來，工程人員尚未儲存確認。</summary>
    public bool NeedsReview { get; set; }
}

internal sealed class DemandSheddingStage
{
    public int Stage { get; init; }
    public double? EstimatedKw { get; set; }
    public required string AlarmLevel { get; set; }
    public required string AlarmText { get; set; }
}

internal sealed class DemandSheddingDevice
{
    public Guid EquipmentId { get; init; }
    public int Stage { get; set; }
    public int Position { get; set; }

    /// <summary>工程人員指定的啟停點；null 代表自動判斷。</summary>
    public Guid? SwitchPointId { get; set; }
}
