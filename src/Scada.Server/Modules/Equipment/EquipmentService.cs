using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;
using Scada.Server.Modules.Equipment.PointSettings;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Graphics;
using Scada.Server.Modules.Energy;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備的新增、修改與刪除。</summary>
internal sealed class EquipmentService(ScadaDbContext database, EquipmentPointStore points,
    EquipmentPlacementService placements, AlarmRuleRemoval removal, EquipmentValidator validator, EquipmentReader reader)
{
    internal sealed record Create(Guid? Id, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, AlarmTarget? AlarmTarget = null,
        AlarmCameras? AlarmCameras = null);
    internal sealed record Edit(int? Revision, string? Name, string? SubsystemId, Guid? PageId, string? Icon = null,
        bool ShowBesidePlan = false, AlarmTarget? AlarmTarget = null,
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
        ValidationFailure rejected = await validator.ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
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
        rejected = await validator.ValidateAlarmAsync(item, input.AlarmTarget, input.AlarmCameras, token);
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
        ValidationFailure rejected = await validator.ValidateAsync(name, input.SubsystemId, input.PageId, input.Icon, token);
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
        // 只檢查改過的跳轉目標：之前指定、現在不再出現的頁面照樣保留，不擋其他修改
        rejected = await validator.ValidateAlarmAsync(item, input.AlarmTarget == item.AlarmTarget ? null : input.AlarmTarget,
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

    private static Guid? PageOf(string? subsystemId, Guid? pageId) =>
        subsystemId is not null && SiteConfigurationService.UsesPages(subsystemId) ? pageId : null;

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
}
