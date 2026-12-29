using System.Security.Claims;

namespace Scada.Server.Modules.Realtime;

/// <summary>警報事件的收件規則，由警報模組提供；即時推送只負責傳送。</summary>
internal interface IAlarmAudience
{
    /// <summary>同一次變化中要推送的事件；大量時只留最急迫的幾則。</summary>
    IReadOnlyList<AlarmPush> Select(IReadOnlyList<AlarmPush> events);

    /// <summary>這個使用者收到的內容（可能經過遮蔽）；不可查看時為 null。</summary>
    Task<AlarmPush?> ViewForAsync(ClaimsPrincipal principal, AlarmPush alarm, CancellationToken token);
}
