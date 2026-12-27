using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment.Placements;

/// <summary>設備與點位另外出現的平面圖頁；放上點位總表的內容存在總表本身。</summary>
internal sealed class EquipmentPlacementService(ScadaDbContext database)
{
    private const int MaxPlacements = 500;

    private sealed record Error(string Code, string Field = "placements");

    public async Task<OperationResult> ReplaceEquipmentAsync(Guid equipmentId, PlacementsInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        if (await LockAsync(equipmentId, token) is not { } item)
        {
            return OperationResult.Missing;
        }

        List<EquipmentPlacement> stored = await database.Set<EquipmentPlacement>()
            .Where(entry => entry.EquipmentId == equipmentId).ToListAsync(token);
        EquipmentPlacement[] wanted = [.. input.Placements!.Select(entry =>
            new EquipmentPlacement(equipmentId, entry!.SubsystemId!, entry.PageId!.Value))];
        ValidationFailure failure = await ValidateAsync(item, input,
            await IsBoardHomeAsync(item, token) ? "boardHome" : null,
            [.. stored.Select(entry => (entry.SubsystemId, entry.PageId))], homeAllowed: false, token);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        EquipmentPlacement[] removed = [.. stored.Except(wanted)];
        database.RemoveRange(removed);
        await RemoveMarkersAsync(removed, token);
        database.AddRange(wanted.Except(stored));
        return await CommitAsync(transaction, wanted.Select(entry => (entry.SubsystemId, entry.PageId)), token);
    }

    public async Task<OperationResult> ReplacePointAsync(Guid equipmentId, Guid pointId, PlacementsInput input,
        CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        EquipmentItem? item = await LockAsync(equipmentId, token);
        EquipmentPoint? point = await database.Set<EquipmentPoint>().AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.PointId == pointId && entry.EquipmentId == equipmentId, token);
        if (item is null || point is null)
        {
            return OperationResult.Missing;
        }

        List<PointPlacement> stored = await database.Set<PointPlacement>()
            .Where(entry => entry.PointId == pointId).ToListAsync(token);
        PointPlacement[] wanted = [.. input.Placements!.Select(entry =>
            new PointPlacement(pointId, entry!.SubsystemId!, entry.PageId!.Value))];
        ValidationFailure failure = await ValidateAsync(item, input,
            await IsBoardHomeAsync(item, token) ? "boardHome" : point.Writable ? "writable" : null,
            [.. stored.Select(entry => (entry.SubsystemId, entry.PageId))], homeAllowed: true, token);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        PointPlacement[] removed = [.. stored.Except(wanted)];
        database.RemoveRange(removed);
        await RemoveMarkersAsync(removed, token);
        database.AddRange(wanted.Except(stored));
        return await CommitAsync(transaction, wanted.Select(entry => (entry.SubsystemId, entry.PageId)), token);
    }

    /// <summary>
    /// 設備或點位變更後移除不再適用的放置（所在頁面改為點位總表、點位改為可控制、所在頁面移到該頁）；由呼叫端儲存。
    /// </summary>
    public async Task PruneAsync(EquipmentItem item, CancellationToken token)
    {
        bool boardHome = await IsBoardHomeAsync(item, token);
        EquipmentPlacement[] equipment = [.. (await database.Set<EquipmentPlacement>()
                .Where(entry => entry.EquipmentId == item.Id).ToListAsync(token))
            .Where(entry => boardHome || IsHome(item, entry.SubsystemId, entry.PageId))];
        database.RemoveRange(equipment);
        // 移到原本另外放置的頁面時，已擺好的標記位置留給所在頁面使用
        await RemoveMarkersAsync([.. equipment.Where(entry => !IsHome(item, entry.SubsystemId, entry.PageId))], token);

        List<EquipmentPoint> points = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => point.EquipmentId == item.Id).ToListAsync(token);
        Guid[] pointIds = [.. points.Select(point => point.PointId)];
        HashSet<Guid> writable = [.. points.Where(point => point.Writable).Select(point => point.PointId)];
        PointPlacement[] single = [.. (await database.Set<PointPlacement>()
                .Where(entry => pointIds.Contains(entry.PointId)).ToListAsync(token))
            .Where(entry => boardHome || writable.Contains(entry.PointId))];
        database.RemoveRange(single);
        await RemoveMarkersAsync(single, token);
    }

    /// <summary>這些設備另外出現的頁面。</summary>
    public async Task<ILookup<Guid, PagePlacement>> OfEquipmentAsync(Guid[] equipmentIds, CancellationToken token) =>
        (await database.Set<EquipmentPlacement>().AsNoTracking().Where(entry => equipmentIds.Contains(entry.EquipmentId))
            .OrderBy(entry => entry.SubsystemId).ThenBy(entry => entry.PageId).ToListAsync(token))
        .ToLookup(entry => entry.EquipmentId, entry => new PagePlacement(entry.SubsystemId, entry.PageId));

    /// <summary>這些點位另外出現的頁面。</summary>
    public async Task<ILookup<Guid, PagePlacement>> OfPointsAsync(Guid[] pointIds, CancellationToken token) =>
        (await database.Set<PointPlacement>().AsNoTracking().Where(entry => pointIds.Contains(entry.PointId))
            .OrderBy(entry => entry.SubsystemId).ThenBy(entry => entry.PageId).ToListAsync(token))
        .ToLookup(entry => entry.PointId, entry => new PagePlacement(entry.SubsystemId, entry.PageId));

    /// <summary>所在頁面是點位總表的設備不放平面圖。</summary>
    private Task<bool> IsBoardHomeAsync(EquipmentItem item, CancellationToken token) =>
        database.Set<SitePage>().AnyAsync(page => page.Id == item.PageId && page.Kind == SitePage.Board, token);

    private static bool IsWellFormed(PlacementsInput input) =>
        input.Placements is { Length: <= MaxPlacements } entries
        && entries.All(entry => entry is { SubsystemId: not null, PageId: not null });

    private static bool IsHome(EquipmentItem item, string subsystemId, Guid pageId) =>
        item.SubsystemId == subsystemId && item.PageId == pageId;

    private Task<EquipmentItem?> LockAsync(Guid equipmentId, CancellationToken token) =>
        database.Set<EquipmentItem>().FromSql($"SELECT * FROM scada_equipment WHERE id = {equipmentId} FOR UPDATE")
            .SingleOrDefaultAsync(token);

    /// <param name="blocked">這個對象完全不能放上平面圖的原因；清空放置仍然允許。</param>
    /// <param name="homeAllowed">單一點位可以放上設備的所在頁面；整台設備已固定出現在該頁。</param>
    private async Task<ValidationFailure> ValidateAsync(EquipmentItem item, PlacementsInput input, string? blocked,
        HashSet<(string, Guid)> stored, bool homeAllowed, CancellationToken token)
    {
        (string SubsystemId, Guid PageId)[] wanted =
            [.. input.Placements!.Select(entry => (entry!.SubsystemId!, entry.PageId!.Value))];
        HashSet<(string, Guid)> linked = [.. (await database.Set<SiteSubsystemPage>().AsNoTracking().ToListAsync(token))
            .Select(link => (link.SubsystemId, link.PageId))];
        HashSet<Guid> boards = [.. await database.Set<SitePage>().Where(page => page.Kind == SitePage.Board)
            .Select(page => page.Id).ToListAsync(token)];
        HashSet<string> enabled = [.. await database.Set<SiteSubsystem>().Where(subsystem => subsystem.Enabled)
            .Select(subsystem => subsystem.Id).ToListAsync(token)];

        HashSet<(string, Guid)> seen = [];
        List<string> codes = [];
        foreach ((string SubsystemId, Guid PageId) target in wanted)
        {
            string? code = !seen.Add(target) ? "duplicate"
                : blocked is not null ? blocked
                : !linked.Contains(target) ? "pageNotConfigured"
                : boards.Contains(target.PageId) ? "boardPage"
                : !SiteConfigurationService.HasEquipmentPlan(target.SubsystemId) ? "dedicatedScreen"
                : !homeAllowed && IsHome(item, target.SubsystemId, target.PageId) ? "homePage"
                // 子系統停用前已放置的可以原樣保留
                : !enabled.Contains(target.SubsystemId) && !stored.Contains(target) ? "subsystemDisabled"
                : null;
            if (code is not null && !codes.Contains(code))
            {
                codes.Add(code);
            }
        }

        ValidationFailure failure = new() { Details = codes.Select(code => new Error(code)).ToArray() };
        foreach (string code in codes)
        {
            failure.Add("placements", Message(code));
        }
        return failure;
    }

    private static string Message(string code) => code switch
    {
        "duplicate" => "同一頁面重複",
        "boardHome" => "所在頁面是點位總表的設備只能放上點位總表",
        "writable" => "可控制的點位只能放上點位總表",
        "pageNotConfigured" => "此頁面不在子系統配置的頁面中",
        "boardPage" => "點位總表的內容請在總表中設定",
        "dedicatedScreen" => "此子系統使用專用畫面，不放設備標記",
        "homePage" => "設備的所在頁面已固定出現",
        _ => "子系統尚未啟用"
    };

    private async Task RemoveMarkersAsync(EquipmentPlacement[] removed, CancellationToken token)
    {
        foreach (EquipmentPlacement entry in removed)
        {
            database.RemoveRange(await database.Set<GraphicEquipmentMarker>().Where(marker =>
                marker.EquipmentId == entry.EquipmentId && marker.SubsystemId == entry.SubsystemId
                && marker.PageId == entry.PageId).ToListAsync(token));
        }
    }

    private async Task RemoveMarkersAsync(PointPlacement[] removed, CancellationToken token)
    {
        foreach (PointPlacement entry in removed)
        {
            database.RemoveRange(await database.Set<GraphicPointMarker>().Where(marker =>
                marker.PointId == entry.PointId && marker.SubsystemId == entry.SubsystemId
                && marker.PageId == entry.PageId).ToListAsync(token));
        }
    }

    private async Task<OperationResult> CommitAsync(IDbContextTransaction transaction,
        IEnumerable<(string SubsystemId, Guid PageId)> saved, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            // 檢查之後頁面才被取消使用
            return OperationResult.Conflict;
        }
        return OperationResult.Completed(new
        {
            placements = saved.OrderBy(entry => entry.SubsystemId, StringComparer.Ordinal).ThenBy(entry => entry.PageId)
                .Select(entry => new PagePlacement(entry.SubsystemId, entry.PageId))
        });
    }
}
