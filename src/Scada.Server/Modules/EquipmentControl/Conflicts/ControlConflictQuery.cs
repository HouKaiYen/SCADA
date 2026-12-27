using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.History;
using Scada.Server.Modules.EquipmentControl.OperationLog;

namespace Scada.Server.Modules.EquipmentControl.Conflicts;

/// <summary>
/// 衝突中的一次控制。Source 為 manual、schedule、rule 或 loadShedding；Name 為操作人、排程或規則名稱；
/// When 為連動送出的時機（成立時、解除時）。
/// </summary>
internal sealed record ConflictCommand(DateTimeOffset At, string Source, string Name, string? When, double Value, string? ValueText);

/// <summary>同一控制對象先後兩次不同的控制。Final 為 true 表示後一次之後沒有再被改掉。</summary>
internal sealed record ControlConflict(Guid Id, string Target, string SubsystemId, Guid EquipmentId, ConflictCommand First,
    ConflictCommand Second, bool Final);

internal sealed record ControlConflictPage(IReadOnlyList<ControlConflict> Items, string? Next);

internal sealed record ControlConflictFilter(TimeSpan Within, DateTimeOffset? From, DateTimeOffset? To, string? Subsystem,
    Guid? Equipment);

/// <summary>由控制紀錄列出短時間內被另一個來源改成不同值的控制。</summary>
internal sealed class ControlConflictQuery(ScadaDbContext database)
{
    /// <summary><paramref name="visible"/> 有值時只列出這些子系統的設備。</summary>
    public async Task<ControlConflictPage> ListAsync(ControlConflictFilter filter, OperationCursor? cursor, int limit,
        string[]? visible, CancellationToken token)
    {
        DateTimeOffset? at = cursor?.At;
        Guid? id = cursor?.Id;
        var rows = await (
            from first in database.Set<EquipmentControlAudit>().AsNoTracking()
            join second in database.Set<EquipmentControlAudit>().AsNoTracking() on first.OverriddenById equals second.Id
            join card in database.Set<EquipmentPoint>() on first.PointId equals card.PointId
            join equipment in database.Set<EquipmentItem>() on card.EquipmentId equals equipment.Id
            where second.AcceptedAt <= first.AcceptedAt + filter.Within
                // 同一人連續操作、同一排程或規則的開與關不算衝突
                && (first.Source != second.Source || (first.SourceName ?? first.Actor) != (second.SourceName ?? second.Actor))
                && (filter.From == null || second.AcceptedAt >= filter.From)
                && (filter.To == null || second.AcceptedAt < filter.To)
                && (filter.Subsystem == null || equipment.SubsystemId == filter.Subsystem)
                && (filter.Equipment == null || equipment.Id == filter.Equipment)
                && (visible == null || visible.Contains(equipment.SubsystemId))
                && (at == null || second.AcceptedAt < at || (second.AcceptedAt == at && second.Id < id))
            orderby second.AcceptedAt descending, second.Id descending
            select new { First = first, Second = second, equipment.SubsystemId, EquipmentId = equipment.Id })
            .Take(limit + 1).ToListAsync(token);

        bool more = rows.Count > limit;
        rows = rows[..Math.Min(rows.Count, limit)];
        ControlTargetTexts texts = await ControlTargetTexts.LoadAsync(database,
            [.. rows.Select(row => row.First.PointId).Distinct()], token);
        return new([.. rows.Select(row => new ControlConflict(row.Second.Id, texts.Target(row.First.PointId), row.SubsystemId,
                row.EquipmentId, Command(row.First, texts), Command(row.Second, texts), row.Second.OverriddenById is null))],
            more ? new OperationCursor(rows[^1].Second.AcceptedAt, rows[^1].Second.Id).ToString() : null);
    }

    private static ConflictCommand Command(EquipmentControlAudit item, ControlTargetTexts texts) =>
        new(item.AcceptedAt, ControlOperationRecords.SourceCode(item.Source), item.SourceName ?? item.Actor, item.Detail, item.Value,
            texts.Value(item));
}
