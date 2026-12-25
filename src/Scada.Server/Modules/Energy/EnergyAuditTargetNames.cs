using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Energy;

/// <summary>提供稽核紀錄的虛擬電表名稱。</summary>
internal sealed class EnergyAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.VirtualMeter];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        return await database.Set<VirtualMeter>().AsNoTracking().Where(item => wanted.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, token);
    }
}
