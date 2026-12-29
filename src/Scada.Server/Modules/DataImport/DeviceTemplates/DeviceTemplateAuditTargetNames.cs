using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>提供稽核紀錄的設備設定檔名稱。</summary>
internal sealed class DeviceTemplateAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.DeviceTemplate];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids,
        CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        return await database.Set<DeviceTemplate>().AsNoTracking().Where(item => wanted.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, token);
    }
}
