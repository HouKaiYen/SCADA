using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備的查詢、新增、修改與刪除。</summary>
internal sealed class EquipmentService(ScadaDbContext database, EquipmentPointStore points,
    EquipmentPlacementService placements, AlarmRuleRemoval removal)
{
    private const int MaxNameLength = 160;
    private const int MaxIconLength = 64;
    private const string FireSubsystem = "fire";

    internal sealed record Create(Guid? Id, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, bool FirePanel = false, AlarmTarget? AlarmTarget = null,
        AlarmCameras? AlarmCameras = null);
    internal sealed record Edit(int? Revision, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, bool FirePanel = false, AlarmTarget? AlarmTarget = null,
        AlarmCameras? AlarmCameras = null);
    internal sealed record Error(string Code, string? Field = null);
    internal sealed record Summary(Guid Id, string Name, string SubsystemId, Guid? PageId, string? Icon,
        bool ShowBesidePlan, bool FirePanel, int Revision, int PointCount, PagePlacement[]? Placements = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AlarmTarget? AlarmTarget = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AlarmCameras? AlarmCameras = null);

    /// <summary><paramref name="visible"/> 有值時只回這些子系統的設備；null 代表不受限。</summary>
    public async Task<OperationResult> ListAsync(string? subsystem, Guid? page, string[]? visible, CancellationToken token)
    {
        IQueryable<EquipmentItem> query = database.Set<EquipmentItem>().AsNoTracking();
        if (visible is not null)
        {
            query = query.Where(item => visible.Contains(item.SubsystemId));
        }
        if (subsystem is not null)
        {
            query = query.Where(item => item.SubsystemId == subsystem);
        }
        if (page is Guid pageId)
        {
            query = query.Where(item => item.PageId == pageId);
        }

        List<Summary> items = await Summaries(query.OrderBy(item => item.Name)).ToListAsync(token);
        return OperationResult.Completed(await WithPlacementsAsync(items, token));
    }

    public async Task<OperationResult> CreateAsync(Create input, CancellationToken token)
    {
        if (input.Id == Guid.Empty)
        {
            return OperationResult.Invalid;
        }

        string name = input.Name?.Trim() ?? "";
        ValidationFailure rejected = await ValidateAsync(name, input.SubsystemId, input.PageId, input.FirePanel, input.Icon, token);
        if (rejected.HasErrors)
        {
            return OperationResult.Rejected(rejected);
        }

        EquipmentItem item = new()
        {
            Id = input.Id ?? Guid.NewGuid(),
            Name = name,
            SubsystemId = input.SubsystemId!,
            PageId = PageOf(input.SubsystemId, input.PageId),
            Icon = input.Icon,
            ShowBesidePlan = input.ShowBesidePlan,
            FirePanel = input.FirePanel,
            AlarmTarget = input.AlarmTarget
        };
        rejected = await ValidateAlarmAsync(item, input.AlarmTarget, input.AlarmCameras, token);
        if (rejected.HasErrors)
        {
            return OperationResult.Rejected(rejected);
        }

        database.Add(item);
        AlarmCameraStore.Add(database, item.Id, input.AlarmCameras);
        OperationResult? failure = await SaveAsync(token);
        return failure ?? OperationResult.Created(await SummaryAsync(item.Id, token));
    }

    public async Task<OperationResult> UpdateAsync(Guid id, Edit input, CancellationToken token)
    {
        EquipmentItem? item = await database.Set<EquipmentItem>().SingleOrDefaultAsync(entry => entry.Id == id, token);
        if (item is null)
        {
            return OperationResult.Missing;
        }
        if (input.Revision is not int revision)
        {
            return OperationResult.Invalid;
        }
        if (revision != item.Revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        string name = input.Name?.Trim() ?? "";
        ValidationFailure rejected = await ValidateAsync(name, input.SubsystemId, input.PageId, input.FirePanel, input.Icon, token);
        if (rejected.HasErrors)
        {
            return OperationResult.Rejected(rejected);
        }

        (string SubsystemId, Guid? PageId) previous = (item.SubsystemId, item.PageId);
        item.Name = name;
        item.SubsystemId = input.SubsystemId!;
        item.PageId = PageOf(input.SubsystemId, input.PageId);
        item.Icon = input.Icon;
        item.ShowBesidePlan = input.ShowBesidePlan;
        item.FirePanel = input.FirePanel;
        // 只檢查改過的跳轉目標：之前指定、現在不再出現的頁面照樣保留，不擋其他修改
        rejected = await ValidateAlarmAsync(item, input.AlarmTarget == item.AlarmTarget ? null : input.AlarmTarget,
            input.AlarmCameras, token);
        if (rejected.HasErrors)
        {
            return OperationResult.Rejected(rejected);
        }
        item.AlarmTarget = input.AlarmTarget;
        await AlarmCameraStore.ReplaceAsync(database, id, input.AlarmCameras, token);
        item.Revision++;
        await placements.PruneAsync(item, token);
        if (previous.PageId is Guid left && previous != (item.SubsystemId, item.PageId))
        {
            // 換頁後原頁面不再出現這台設備，其位置與設備的變更同一次儲存移除
            database.RemoveRange(await database.Set<GraphicEquipmentMarker>().Where(marker => marker.EquipmentId == id
                && marker.SubsystemId == previous.SubsystemId && marker.PageId == left).ToListAsync(token));
        }
        OperationResult? failure = await SaveAsync(token);
        return failure ?? OperationResult.Completed(await SummaryAsync(id, token));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        EquipmentItem? item = await database.Set<EquipmentItem>()
            .FromSql($"SELECT * FROM scada_equipment WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(token);
        if (item is null)
        {
            return OperationResult.Missing;
        }

        // 設備列已鎖定，外鍵會擋下同時把它選為來源的儲存
        if (await database.Set<DemandSheddingSettings>().AnyAsync(settings => settings.SourceEquipmentId == id, token))
        {
            return OperationResult.ConflictBecause("inUse", "這個電表是需量卸載的需量來源，請先在需量卸載設定改用其他電表。");
        }

        Guid[] pointIds = [.. await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == id)
            .Select(point => point.PointId).ToListAsync(token)];
        await points.RemovePointsAsync(pointIds, token);
        await database.Set<EquipmentItem>().Where(entry => entry.Id == id).ExecuteDeleteAsync(token);
        await transaction.CommitAsync(token);
        await removal.PublishAsync();
        return OperationResult.Applied;
    }

    private async Task<ValidationFailure> ValidateAlarmAsync(EquipmentItem item, AlarmTarget? target,
        AlarmCameras? cameras, CancellationToken token)
    {
        List<Error> errors = [];
        ValidationFailure failure = new() { Details = errors };
        void Reject(string code, string field, string message)
        {
            errors.Add(new Error(code, field));
            failure.Add(field, message);
        }

        if (target is not null)
        {
            Guid[] pointIds = [.. await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == item.Id)
                .Select(point => point.PointId).ToListAsync(token)];
            if (!await AlarmTargetRules.AllowsAsync(database, item, pointIds, target, token))
            {
                Reject("invalidAlarmTarget", "alarmTarget", AlarmTargetRules.Message);
            }
        }
        if (cameras is not null && !cameras.IsValid())
        {
            Reject("invalidAlarmCameras", "alarmCameras", "攝影機調整不正確：同一台不可重複加入或排除");
        }
        return failure;
    }

    private static Guid? PageOf(string? subsystemId, Guid? pageId) =>
        subsystemId is not null && SiteConfigurationService.UsesPages(subsystemId) ? pageId : null;

    private async Task<ValidationFailure> ValidateAsync(string name, string? subsystemId, Guid? pageId, bool firePanel,
        string? icon, CancellationToken token)
    {
        List<Error> errors = [];
        ValidationFailure failure = new() { Details = errors };
        void Reject(string code, string field, string message)
        {
            errors.Add(new Error(code, field));
            failure.Add(field, message);
        }

        if (name.Length == 0)
        {
            Reject("blank", "name", "設備名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            Reject("tooLong", "name", $"設備名稱不可超過 {MaxNameLength} 字");
        }
        if (icon is { Length: 0 or > MaxIconLength })
        {
            Reject("invalidIcon", "icon", "設備圖示不正確");
        }

        SiteSubsystem? subsystem = subsystemId is null ? null
            : await database.Set<SiteSubsystem>().AsNoTracking().SingleOrDefaultAsync(item => item.Id == subsystemId, token);
        if (subsystem is null)
        {
            Reject("unknownSubsystem", "subsystemId", "沒有這個子系統，請先在「子系統及頁面」設定");
        }
        else if (!subsystem.Enabled)
        {
            Reject("subsystemDisabled", "subsystemId", "子系統尚未啟用");
        }
        else if (!SiteConfigurationService.UsesPages(subsystem.Id))
        {
            if (pageId is Guid given && given != Guid.Empty)
            {
                Reject("pageNotConfigured", "pageId", "此子系統不使用頁面");
            }
        }
        else if (pageId is null || pageId == Guid.Empty)
        {
            // 受信總機以點位或警報群組放上點位總表，不放在平面圖
            if (!(firePanel && subsystem.Id == FireSubsystem))
            {
                Reject("pageNotConfigured", "pageId", "請選擇設備所在的平面圖頁");
            }
        }
        else if (pageId is not Guid page || !await database.Set<SiteSubsystemPage>()
            .AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == page, token))
        {
            Reject("pageNotConfigured", "pageId", "此頁面不在子系統配置的頁面中");
        }
        else if (await database.Set<SitePage>().AnyAsync(item => item.Id == page && item.Kind == SitePage.Board, token))
        {
            Reject("boardPage", "pageId", "點位總表不能作為設備的所在頁面");
        }
        return failure;
    }

    private async Task<OperationResult?> SaveAsync(CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ux_equipment_name"
        })
        {
            ValidationFailure duplicate = new() { Details = new[] { new Error("duplicate", "name") } };
            duplicate.Add("name", "同一子系統同一頁面已有相同名稱的設備");
            return OperationResult.Rejected(duplicate);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        })
        {
            return OperationResult.Conflict;
        }
    }

    private async Task<Summary> SummaryAsync(Guid id, CancellationToken token) =>
        (await WithPlacementsAsync([await Summaries(database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => item.Id == id)).SingleAsync(token)], token))[0];

    private async Task<List<Summary>> WithPlacementsAsync(List<Summary> items, CancellationToken token)
    {
        Guid[] ids = [.. items.Select(item => item.Id)];
        ILookup<Guid, PagePlacement> placed = await placements.OfEquipmentAsync(ids, token);
        Dictionary<Guid, AlarmTarget?> targets = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)).ToDictionaryAsync(item => item.Id, item => item.AlarmTarget, token);
        Dictionary<Guid, AlarmCameras> cameras = await AlarmCameraStore.ReadAsync(database, ids, token);
        return [.. items.Select(item => item with
        {
            Placements = [.. placed[item.Id]],
            AlarmTarget = targets[item.Id],
            AlarmCameras = cameras.GetValueOrDefault(item.Id)
        })];
    }

    private IQueryable<Summary> Summaries(IQueryable<EquipmentItem> query)
    {
        IQueryable<EquipmentPoint> equipmentPoints = database.Set<EquipmentPoint>();
        return query.Select(item => new Summary(item.Id, item.Name, item.SubsystemId, item.PageId, item.Icon,
            item.ShowBesidePlan, item.FirePanel, item.Revision,
            equipmentPoints.Count(point => point.EquipmentId == item.Id)));
    }
}
