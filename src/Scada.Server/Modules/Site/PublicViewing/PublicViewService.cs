using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Site.PublicViewing;

/// <summary>免登入查看設定（開放的子系統、內部網段、排除位址與對外入口）的讀取與整份替換。</summary>
internal sealed class PublicViewService(ScadaDbContext database, IRealtimeUpdates updates)
{
    private const int MaxNetworks = 100;
    private const int MaxDescriptionLength = 128;

    internal sealed record NetworkInput(string? Network, bool? Excluded, string? Description = null);
    internal sealed record Edit(int? Revision, string?[]? Subsystems, NetworkInput?[]? Networks, bool ExternalEntry = false);
    internal sealed record View(int Revision, string[] Subsystems, SiteInternalNetwork[] Networks, bool ExternalEntry);

    public async Task<OperationResult> GetAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

    public async Task<OperationResult> SaveAsync(Edit input, CancellationToken token)
    {
        if (input.Revision is not int revision || input.Subsystems is not { } subsystems
            || input.Networks is not { Length: <= MaxNetworks } networks
            || networks.Any(item => item is not { Excluded: not null } || item.Description?.Length > MaxDescriptionLength))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // 與案場配置儲存鎖同一列：檢查「已啟用」之後不會被同時停用
        int current = await database.Database
            .SqlQuery<int>($"SELECT public_view_revision AS \"Value\" FROM scada_site_configuration WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        if (current != revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        List<SiteSubsystem> stored = await database.Set<SiteSubsystem>().AsNoTracking().ToListAsync(token);
        ValidationFailure failure = new();
        for (int index = 0; index < subsystems.Length; index++)
        {
            if (!stored.Any(item => item.Enabled && item.Id == subsystems[index]))
            {
                failure.Add($"subsystems[{index}]", "只能開放已啟用的子系統");
            }
        }

        List<SiteInternalNetwork> next = [];
        for (int index = 0; index < networks.Length; index++)
        {
            NetworkInput item = networks[index]!;
            string? normalized = InternalNetworks.Normalize(item.Network);
            if (normalized is null)
            {
                failure.Add($"networks[{index}].network", $"「{item.Network}」不是 /8 到 /32 的 IPv4 網段");
            }
            else if (next.Any(other => other.Network == normalized))
            {
                failure.Add($"networks[{index}].network", $"「{item.Network}」與清單中的網段重複");
            }
            else
            {
                next.Add(new(normalized, item.Excluded!.Value, item.Description?.Trim() ?? ""));
            }
        }
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        string[] open = [.. subsystems.Select(id => id!).Distinct()];
        await database.Set<SiteSubsystem>().ExecuteUpdateAsync(
            update => update.SetProperty(item => item.PublicView, item => open.Contains(item.Id)), token);
        await database.Set<SiteInternalNetwork>().ExecuteDeleteAsync(token);
        database.AddRange(next);
        await database.SaveChangesAsync(token);
        await database.Set<SiteConfiguration>().ExecuteUpdateAsync(
            update => update.SetProperty(item => item.PublicViewRevision, revision + 1)
                .SetProperty(item => item.PublicViewExternal, input.ExternalEntry), token);
        await transaction.CommitAsync(token);
        database.ChangeTracker.Clear();
        // 開放範圍或網段改變：訪客連線立即中斷，重新連線時依新設定判斷
        updates.DisconnectVisitors();
        return OperationResult.Completed(await ReadAsync(token));
    }

    private async Task<View> ReadAsync(CancellationToken token)
    {
        // 版本先讀：之間有人儲存時版本偏舊，以此版本送出會得到 409 而不是覆蓋
        SiteConfiguration site = await database.Set<SiteConfiguration>().AsNoTracking().SingleAsync(token);
        string[] subsystems = await database.Set<SiteSubsystem>().AsNoTracking().Where(item => item.Enabled && item.PublicView)
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).Select(item => item.Id).ToArrayAsync(token);
        SiteInternalNetwork[] networks = await database.Set<SiteInternalNetwork>().AsNoTracking()
            .OrderBy(item => item.Excluded).ThenBy(item => item.Network).ToArrayAsync(token);
        return new View(site.PublicViewRevision, subsystems, networks, site.PublicViewExternal);
    }
}
