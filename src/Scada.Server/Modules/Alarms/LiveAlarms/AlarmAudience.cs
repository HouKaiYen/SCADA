using System.Security.Claims;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms.LiveAlarms;

/// <summary>
/// <c>AlarmEvent</c> 推送給誰、送什麼內容；查看範圍與警報清單（<see cref="AlarmEntryReader.Visible"/>）同一規則。
/// </summary>
internal sealed class AlarmAudience(RoleAccess access) : IAlarmAudience
{
    /// <summary>同一次變化在一個子系統最多推送的則數，其餘由客戶端以則數呈現。</summary>
    private const int MaxPerSubsystem = 20;

    public IReadOnlyList<AlarmPush> Select(IReadOnlyList<AlarmPush> events) => MostUrgent(events);

    /// <summary>大量警報同時變化時，每個子系統的每種變化只留最急迫的幾則：等級高者在前，同等級較早發生者在前。</summary>
    internal static IReadOnlyList<AlarmPush> MostUrgent(IReadOnlyList<AlarmPush> events) =>
        [.. events.GroupBy(item => (item.SubsystemId, item.Change)).SelectMany(group => group.Count() <= MaxPerSubsystem
            ? group
            : group.OrderBy(item => AlarmLevels.RankOf(item.Level))
                .ThenBy(item => item.RaisedAt).ThenBy(item => item.Id).Take(MaxPerSubsystem))];

    public async Task<AlarmPush?> ViewForAsync(ClaimsPrincipal principal, AlarmPush alarm, CancellationToken token)
    {
        if (!await CanViewAsync(principal, alarm, token))
        {
            return null;
        }

        // 訪客看不到帳號與連動規則
        return VisitorPrincipal.Is(principal) ? alarm with { AcknowledgedBy = null, Rule = null } : alarm;
    }

    /// <summary>
    /// 頁面的可見性由所屬子系統決定；沒有所在頁面的警報依子系統查看權。
    /// 群組警報另送給看得到任一成員子系統的帳號，訪客除外（與警報清單同一規則）。
    /// </summary>
    private async Task<bool> CanViewAsync(ClaimsPrincipal principal, AlarmPush alarm, CancellationToken token)
    {
        if (alarm.PageId is Guid page
            ? await access.CanViewPageAsync(principal, RoleAccess.Slug(alarm.SubsystemId, page), token)
            : await access.CanOnSubsystemAsync(principal, alarm.SubsystemId, RoleActions.View, token))
        {
            return true;
        }

        if (!VisitorPrincipal.Is(principal))
        {
            foreach (string subsystem in alarm.MemberSubsystems)
            {
                if (await access.CanOnSubsystemAsync(principal, subsystem, RoleActions.View, token))
                {
                    return true;
                }
            }
        }

        return false;
    }
}
