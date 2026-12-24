using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>提供稽核紀錄的排程與連動規則名稱（識別碼前 8 碼）。</summary>
internal sealed class ControlAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.Schedule, AuditTargetKind.Interlock];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        return kind == AuditTargetKind.Schedule
            ? (await database.Set<ManagedSchedule>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .Select(item => item.Id).ToListAsync(token)).ToDictionary(id => id, id => "排程 " + id.ToString()[..8])
            : (await database.Set<EquipmentInterlockRule>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .Select(item => new { item.Id, item.Name }).ToListAsync(token)).ToDictionary(item => item.Id, item => item.Name);
    }
}
