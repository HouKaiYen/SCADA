using Scada.Server.Modules.Points;
using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Alarms.LiveAlarms;

internal sealed record TriggeredSource(Guid PointId, string PointName, Guid DeviceId, string DeviceName);

/// <summary>警報事件的讀取結果。</summary>
internal sealed class AlarmEntry
{
    public Guid Id { get; init; }
    public Guid? RuleId { get; init; }
    public required string Name { get; init; }
    public required string Category { get; set; }
    public int Priority { get; init; }
    public string? PagePath { get; set; }
    public DateTime RaisedAt { get; init; }
    public DateTime? RecoveredAt { get; init; }
    public DateTime? AcknowledgedAt { get; init; }
    public string? AcknowledgedBy { get; set; }
    public bool Incomplete { get; init; }
    public required Guid[] TriggeredPointIds { get; set; }
    public IReadOnlyList<TriggeredSource> TriggeredSources { get; set; } = [];
    // 發生當下的快照；遷移前的舊事件可能為空
    public string? AlarmText { get; init; }
    public string? Level { get; init; }
    /// <summary>急迫順序：重大、一般（含沒有分級）、提示，與 <see cref="AlarmLevels.All"/> 的順序相同。</summary>
    [JsonIgnore]
    public int Rank { get; init; }
    public string? SubsystemId { get; init; }
    public string? SubsystemName { get; init; }
    public Guid? PageId { get; init; }
    public string? PageName { get; init; }
    public Guid? EquipmentId { get; init; }
    public string? EquipmentName { get; init; }
    public Guid? PointId { get; init; }
    public string? PointName { get; init; }
    public string? StateText { get; init; }
    public double? TriggerValue { get; init; }
    /// <summary>由連動觸發時的規則名稱。</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Rule { get; set; }
    /// <summary>跳轉目標，與 <c>AlarmEvent</c> 相同；沒有目標時為 null。</summary>
    public string? Href { get; set; }
}
