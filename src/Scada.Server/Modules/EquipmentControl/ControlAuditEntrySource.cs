using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>把設備控制命令紀錄（命令與預備）併入稽核查詢；控制命令不屬於任何分類，指定分類時不納入。</summary>
internal sealed class ControlAuditEntrySource(ScadaDbContext database) : IAuditEntrySource
{
    public async Task<List<AuditReader.Entry>> ListAsync(int limit, AuditReader.Filter filter, CancellationToken token)
    {
        if (filter.Category != null)
        {
            return [];
        }

        return await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => (filter.From == null || item.AcceptedAt >= filter.From) && (filter.To == null || item.AcceptedAt < filter.To)
                && (filter.Actor == null || item.Actor == filter.Actor)
                && (filter.Operation == null
                    || filter.Operation == (item.TargetKind == "arming" ? "control.arming"
                        : item.TargetKind == "rule" ? "control.rule" : item.TargetKind == "button" ? "control.button"
                        : item.TargetKind == "group" ? "control.group" : item.TargetKind == "release" ? "control.release"
                        : "control.execute")))
            .OrderByDescending(item => item.AcceptedAt).ThenByDescending(item => item.Id).Take(limit)
            .Select(item => new AuditReader.Entry(item.Id, item.AcceptedAt, item.Actor,
                item.TargetKind == "arming" ? "control.arming" : item.TargetKind == "rule" ? "control.rule"
                    : item.TargetKind == "button" ? "control.button" : item.TargetKind == "group" ? "control.group"
                    : item.TargetKind == "release" ? "control.release" : "control.execute",
                item.PointId.ToString(), item.Outcome,
                item.Source, item.Reason ?? item.Feedback, null, null)).ToListAsync(token);
    }
}
