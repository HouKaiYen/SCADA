using Scada.Server.Modules.Accounts;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.EquipmentControl.Arming;

/// <summary>
/// 點位警報開關的控制：經共用控制入口，手動須有所屬設備的啟動與停止權限，只更新 <see cref="PointArming"/>，不呼叫通訊驅動。
/// </summary>
internal static class PointArmingControl
{
    internal sealed record Prepared(EquipmentControlAudit Audit, EquipmentCommandSource Source);

    /// <summary>目標須為已啟用警報並提供警報開關的設備點位；值只能是 1 或 0；手動命令另需授權。不成立時為 null。</summary>
    public static async Task<Prepared?> PrepareAsync(ScadaDbContext database, RoleAccess access, EquipmentControlAudit audit,
        EquipmentControlRequest request, CancellationToken token)
    {
        if (request.Value is not (0d or 1d) || !Enum.IsDefined(request.Source))
        {
            return null;
        }

        Guid? equipment = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join alarm in database.Set<PointAlarm>().AsNoTracking() on setting.PointId equals alarm.PointId
            where setting.PointId == request.PointId && alarm.Enabled && alarm.ArmingSwitch
            select (Guid?)setting.EquipmentId).SingleOrDefaultAsync(token);
        if (equipment is not Guid equipmentId)
        {
            return null;
        }

        if (request.Source == EquipmentCommandSource.Manual && !await CanSwitchAsync(access, request.Actor, equipmentId, token))
        {
            audit.Reason = ControlReasons.Forbidden;
            return null;
        }

        return new Prepared(audit, request.Source);
    }

    /// <summary>警報開關的開與關都會改變保全狀態，因此手動切換須同時具備該設備的啟動與停止權限。</summary>
    private static async Task<bool> CanSwitchAsync(RoleAccess access, string actor, Guid equipmentId, CancellationToken token) =>
        await access.CanOnEquipmentAsync(actor, equipmentId, RoleActions.ControlStart, token)
        && await access.CanOnEquipmentAsync(actor, equipmentId, RoleActions.ControlStop, token);

    /// <summary>依受理順序保存開關狀態，最後一次為準；保存值即是結果，因此回饋立即為 confirmed。</summary>
    public static async Task ApplyAsync(ScadaDbContext database, IReadOnlyList<Prepared> prepared, DateTimeOffset now,
        CancellationToken token)
    {
        foreach (Prepared item in prepared)
        {
            await SaveAsync(database, item, now, token);
        }
    }

    private static async Task SaveAsync(ScadaDbContext database, Prepared item, DateTimeOffset now, CancellationToken token)
    {
        EquipmentControlAudit audit = item.Audit;
        bool armed = audit.Value == 1;
        string source = item.Source.ToString().ToLowerInvariant();
        string? updatedBy = item.Source == EquipmentCommandSource.Manual ? audit.Actor : null;
        // 同一批的前一筆可能尚未儲存；FindAsync 先找追蹤中的實體
        PointArming? current = await database.Set<PointArming>().FindAsync([audit.PointId], token);
        if (current is null)
        {
            database.Add(new PointArming
            {
                PointId = audit.PointId,
                Armed = armed,
                Source = source,
                UpdatedBy = updatedBy,
                UpdatedAt = now
            });
        }
        else
        {
            current.Armed = armed;
            current.Source = source;
            current.UpdatedBy = updatedBy;
            current.UpdatedAt = now;
        }

        audit.ExecutedAt = now;
        audit.Outcome = "written";
        audit.Feedback = "confirmed";
        audit.ObservedValue = audit.Value;
    }
}
