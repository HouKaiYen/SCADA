using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.ConfigVersions.Versions;

/// <summary>提供稽核紀錄的工程設定存檔名稱。</summary>
internal sealed class ConfigVersionAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.ConfigVersion];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids,
        CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        return await database.Set<ConfigVersion>().AsNoTracking().Where(item => wanted.Contains(item.Id))
            // 不讀版本內容（整份設定），只取名稱
            .Select(item => new { item.Id, item.Name })
            .ToDictionaryAsync(item => item.Id, item => item.Name, token);
    }
}
