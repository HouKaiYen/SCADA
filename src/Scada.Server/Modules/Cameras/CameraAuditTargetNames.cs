using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Cameras;

/// <summary>提供稽核紀錄的攝影機名稱。</summary>
internal sealed class CameraAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.Camera];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids,
        CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        return await database.Set<Camera>().AsNoTracking().Where(item => wanted.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, item => item.Name, token);
    }
}
