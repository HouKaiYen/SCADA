using Scada.Server.Modules.Equipment.Items;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;
using Scada.Server.Modules.Equipment.PointSettings;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備的新增、修改與刪除。</summary>
internal sealed class EquipmentService(ScadaDbContext database, EquipmentPointStore points,
    EquipmentPlacementService placements, IPointAlarms alarms, IEquipmentMarkers markers,
    IEnumerable<IEquipmentDeletionGuard> deletionGuards, EquipmentReader reader, IPointBoardContents boards)
{
    private const int MaxNameLength = 160;
    private const int MaxIconLength = 64;

    internal sealed record Create(Guid? Id, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, AlarmTarget? AlarmTarget = null,
        AlarmCameras? AlarmCameras = null);
    internal sealed record Edit(int? Revision, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool? ShowBesidePlan = null, AlarmTarget? AlarmTarget = null,
        AlarmCameras? AlarmCameras = null);
    internal sealed record Error(string Code, string? Field = null);
    internal sealed record Summary(Guid Id, string Name, string SubsystemId, Guid? PageId, string? Icon,
        bool ShowBesidePlan, int Revision, int PointCount, PagePlacement[]? Placements = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AlarmTarget? AlarmTarget = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AlarmCameras? AlarmCameras = null);

    public async Task<OperationResult> CreateAsync(Create input, CancellationToken token)
    {
        if (input.Id == Guid.Empty)
        {
            return OperationResult.Invalid;
        }

        string name = input.Name?.Trim() ?? "";
        ValidationFailure rejected = await ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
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
        return failure ?? OperationResult.Created(await reader.SummaryAsync(item.Id, token));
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
        ValidationFailure rejected = await ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
        if (rejected.HasErrors)
        {
            return OperationResult.Rejected(rejected);
        }

        (string SubsystemId, Guid? PageId) previous = (item.SubsystemId, item.PageId);
        item.Name = name;
        item.SubsystemId = input.SubsystemId!;
        item.PageId = PageOf(input.SubsystemId, input.PageId);
        item.Icon = input.Icon;
        item.ShowBesidePlan = input.ShowBesidePlan ?? item.ShowBesidePlan;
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
            await markers.RemoveAsync([new EquipmentPlacement(id, previous.SubsystemId, left)], token);
        }
        OperationResult? failure = await SaveAsync(token);
        return failure ?? OperationResult.Completed(await reader.SummaryAsync(id, token));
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

        foreach (IEquipmentDeletionGuard guard in deletionGuards)
        {
            if (await guard.CheckAsync(id, token) is { } blocked)
            {
                return blocked;
            }
        }

        Guid[] pointIds = [.. await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == id)
            .Select(point => point.PointId).ToListAsync(token)];
        await points.RemovePointsAsync(pointIds, token);
        await database.Set<EquipmentItem>().Where(entry => entry.Id == id).ExecuteDeleteAsync(token);
        await transaction.CommitAsync(token);
        await alarms.PublishAsync();
        return OperationResult.Applied;
    }

    private static Guid? PageOf(string? subsystemId, Guid? pageId) =>
        subsystemId is not null && SubsystemCatalog.UsesPages(subsystemId) ? pageId : null;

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

    /// <summary>檢查設備的名稱、圖示、所屬子系統與頁面。</summary>
    private async Task<ValidationFailure> ValidateAsync(string name, string? subsystemId, Guid? pageId,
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
        else if (!SubsystemCatalog.UsesPages(subsystem.Id))
        {
            if (pageId is Guid given && given != Guid.Empty)
            {
                Reject("pageNotConfigured", "pageId", "此子系統不使用頁面");
            }
        }
        else if (pageId is null || pageId == Guid.Empty)
        {
            Reject("pageNotConfigured", "pageId", "請選擇設備所在的頁面");
        }
        else if (pageId is not Guid page || !await database.Set<SiteSubsystemPage>()
            .AnyAsync(link => link.SubsystemId == subsystemId && link.PageId == page, token))
        {
            Reject("pageNotConfigured", "pageId", "此頁面不在子系統配置的頁面中");
        }
        return failure;
    }

    /// <summary>檢查警報跳轉目標與攝影機調整。</summary>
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
            if (!await AlarmTargetValidator.AllowsAsync(database, boards, item, pointIds, target, token))
            {
                Reject("invalidAlarmTarget", "alarmTarget", AlarmTargetValidator.Message);
            }
        }
        if (cameras is not null && !cameras.IsValid())
        {
            Reject("invalidAlarmCameras", "alarmCameras", "攝影機調整不正確：同一台不可重複加入或排除");
        }
        return failure;
    }
}
