using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.Interlocks;

namespace Scada.Server.Modules.EquipmentControl.OperationLog;

/// <summary>
/// 一筆操作紀錄。Action 為控制（control、arming）、紀錄文字（log）、規則未執行（rule）或受稽核的操作代碼；
/// Value 與 ValueText 只有控制有值。按下虛擬按鍵與套用控制群組也列為控制（control）。
/// </summary>
internal sealed record OperationRecord(Guid Id, DateTimeOffset At, string Source, string Actor, string Target,
    string Action, double? Value, string? ValueText, string Result, string? Reason, string? Detail,
    DateTimeOffset? ScheduledAt, string? SubsystemId, Guid? EquipmentId);

internal sealed record OperationPage(IReadOnlyList<OperationRecord> Items, string? Next);

internal sealed record OperationFilter(DateTimeOffset? From, DateTimeOffset? To, string? Source, string? Result, string? Text,
    string? Subsystem, Guid? Equipment, string[]? Actions = null);

internal sealed class OperationLogQuery(ScadaDbContext database, InterlockTargets targets, IConfiguration configuration)
{
    /// <summary>
    /// <paramref name="named"/> 有值代表訪客：只列控制紀錄（不含稽核操作與連動規則紀錄），
    /// 只顯示其中這些排程的名稱，連動名稱與內部說明不回傳。
    /// </summary>
    public async Task<OperationPage> ListAsync(OperationFilter filter, OperationCursor? cursor, int limit,
        string[]? visible, IReadOnlySet<Guid>? named, CancellationToken token)
    {
        OperationCandidates candidates = await OperationCandidates.CreateAsync(database, filter, visible, named is not null, token);
        List<OperationRecord> found = [];
        while (true)
        {
            List<EquipmentControlAudit> commands = await candidates.CommandsAsync(cursor, token);
            List<AuditEvent> events = await candidates.EventsAsync(cursor, token);
            // 某一來源還有更舊的資料時，只能處理到它這批最舊的位置，合併後才不漏筆
            OperationCursor? floor = candidates.Floor;
            bool Ready(DateTimeOffset at, Guid id) => (cursor is null || cursor.Precedes(at, id))
                && (floor is null || !floor.Precedes(at, id));
            List<OperationRecord> records =
            [
                .. await ControlOperationRecords.ReadAsync(database, targets,
                    [.. commands.Where(item => Ready(item.AcceptedAt, item.Id))], visible, named, token),
                .. await EventOperationRecords.ReadAsync(database, targets, configuration,
                    [.. events.Where(item => Ready(item.OccurredAt, item.Id))], visible, token)
            ];
            found.AddRange(records.Where(item => Matches(item, filter))
                .OrderByDescending(item => item.At).ThenByDescending(item => item.Id.ToString("N")));
            if (found.Count > limit)
            {
                OperationRecord last = found[limit - 1];
                return new(found[..limit], new OperationCursor(last.At, last.Id).ToString());
            }

            if (floor is null)
            {
                return new(found, null);
            }

            cursor = floor;
        }
    }

    private static bool Matches(OperationRecord item, OperationFilter filter) =>
        (filter.Source is null || item.Source == filter.Source)
        && (filter.Result is null || item.Result == filter.Result)
        && (filter.Subsystem is null || item.SubsystemId == filter.Subsystem)
        && (filter.Equipment is null || item.EquipmentId == filter.Equipment)
        && (filter.Actions is null || filter.Actions.Contains(item.Action))
        && (filter.Text is null || item.Actor.Contains(filter.Text, StringComparison.OrdinalIgnoreCase)
            || item.Target.Contains(filter.Text, StringComparison.OrdinalIgnoreCase));
}
