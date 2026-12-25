using System.Text.Json.Serialization;

namespace Scada.Server.Modules.Realtime;

/// <summary>
/// 推送給客戶端的一則警報事件（<c>AlarmEvent</c>）。<paramref name="Change"/> 為 raised、acknowledged 或 recovered；
/// <paramref name="Href"/> 為跳轉網址，沒有目標時為 null；<paramref name="Rule"/> 為觸發它的連動規則名稱。子系統與頁面同時決定哪些連線收得到。
/// </summary>
internal sealed record AlarmPush(Guid Id, string Change, string? Level, string Text, string SubsystemId, Guid? PageId,
    string? PageName, string? EquipmentName, DateTime RaisedAt, string? Href, string? AcknowledgedBy, DateTime? AcknowledgedAt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Rule)
{
    /// <summary>群組警報其他成員所屬的子系統；只用來決定誰收得到，不送給客戶端。</summary>
    [JsonIgnore]
    public string[] MemberSubsystems { get; init; } = [];
}
