using Scada.Server.Modules.DataImport.PointTable;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>提供稽核紀錄的排程、連動規則、虛擬按鍵與控制群組名稱。</summary>
internal sealed class ControlAuditTargetNames(ScadaDbContext database, IConfiguration configuration) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } =
        [AuditTargetKind.Schedule, AuditTargetKind.Interlock, AuditTargetKind.VirtualButton, AuditTargetKind.ControlGroup];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        if (kind == AuditTargetKind.VirtualButton)
        {
            return await database.Set<VirtualButton>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .ToDictionaryAsync(item => item.Id, item => item.Name, token);
        }

        if (kind == AuditTargetKind.ControlGroup)
        {
            return await database.Set<ControlGroup>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .ToDictionaryAsync(item => item.Id, item => item.Name, token);
        }

        return kind == AuditTargetKind.Schedule
            ? (await database.Set<ManagedSchedule>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .ToListAsync(token)).ToDictionary(item => item.Id, item => ScheduleService.DisplayName(item.Id,
                    ScheduleService.Read(item.Published ?? item.Draft, configuration)!))
            : (await database.Set<EquipmentInterlockRule>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .Select(item => new { item.Id, item.Name }).ToListAsync(token)).ToDictionary(item => item.Id, item => item.Name);
    }
}
