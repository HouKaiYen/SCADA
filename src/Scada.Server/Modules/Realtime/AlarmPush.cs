using Scada.Server.Modules.Points;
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

    /// <summary>同一次變化在一個子系統最多推送的則數，其餘由客戶端以則數呈現。</summary>
    private const int MaxPerSubsystem = 20;

    /// <summary>大量警報同時變化時，每個子系統的每種變化只留最急迫的幾則：等級高者在前，同等級較早發生者在前。</summary>
    internal static IReadOnlyList<AlarmPush> MostUrgent(IReadOnlyList<AlarmPush> events) =>
        [.. events.GroupBy(item => (item.SubsystemId, item.Change)).SelectMany(group => group.Count() <= MaxPerSubsystem
            ? group
            : group.OrderBy(item => AlarmLevels.RankOf(item.Level))
                .ThenBy(item => item.RaisedAt).ThenBy(item => item.Id).Take(MaxPerSubsystem))];
}
