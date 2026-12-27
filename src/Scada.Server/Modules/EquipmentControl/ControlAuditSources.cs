using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>把設備控制命令紀錄（命令與預備）併入稽核查詢；控制命令不屬於任何分類，指定分類時不納入。</summary>
internal sealed class ControlAuditEntrySource(ScadaDbContext database) : IAuditEntrySource
{
    public async Task<List<AuditStore.Entry>> ListAsync(int limit, AuditStore.Filter filter, CancellationToken token)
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
            .Select(item => new AuditStore.Entry(item.Id, item.AcceptedAt, item.Actor,
                item.TargetKind == "arming" ? "control.arming" : item.TargetKind == "rule" ? "control.rule"
                    : item.TargetKind == "button" ? "control.button" : item.TargetKind == "group" ? "control.group"
                    : item.TargetKind == "release" ? "control.release" : "control.execute",
                item.PointId.ToString(), item.Outcome,
                item.Source, item.Reason ?? item.Feedback, null, null)).ToListAsync(token);
    }
}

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
                .ToListAsync(token)).ToDictionary(item => item.Id, item => ScheduleDefinitions.DisplayName(item.Id,
                    ScheduleDefinitions.Read(item.Published ?? item.Draft, configuration)!))
            : (await database.Set<EquipmentInterlockRule>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                .Select(item => new { item.Id, item.Name }).ToListAsync(token)).ToDictionary(item => item.Id, item => item.Name);
    }
}
