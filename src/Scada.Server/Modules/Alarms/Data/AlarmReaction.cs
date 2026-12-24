namespace Scada.Server.Modules.Alarms;

/// <summary>單一等級的警報發生時，監控畫面的反應；全案場共用。</summary>
internal sealed class AlarmReaction
{
    public required string Level { get; init; }
    public bool Popup { get; set; }
    public required string Sound { get; set; }
    public bool Jump { get; set; }
}

/// <summary>警報反應整份設定的版本（單列）。</summary>
internal sealed class AlarmReactionRevision
{
    public bool Singleton { get; init; } = true;
    public int Revision { get; set; }
}
