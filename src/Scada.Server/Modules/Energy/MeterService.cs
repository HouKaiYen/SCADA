using Scada.Server.Modules.Energy.Meters;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Screens;

namespace Scada.Server.Modules.Energy;

internal sealed record MeterPointInput(Guid PointId, string? Item);

/// <summary>Items 為 null 代表全部項目；Display 為 null 代表顯示勾選的量測項目。</summary>
internal sealed record MeterInput(int Revision, string? Kind, Guid? ModuleId, string[]? Items, string[]? Display,
    MeterPointInput[]? Points);

internal sealed record MeterView(Guid EquipmentId, string Name, int Revision, string Kind, Guid? ModuleId,
    string[]? Items, string[]? Display, MeterPointInput[] Points);

internal sealed class MeterService(ScadaDbContext database, ScreenPointCache screens)
{
    private const string Measure = "measure";
    private const string Display = "display";

    public async Task<OperationResult> ListAsync(string? kind, CancellationToken token)
    {
        if (kind is not null && !MeterCatalog.IsKind(kind))
        {
            return OperationResult.Invalid;
        }

        return OperationResult.Completed(await ViewsAsync(
            [.. (await MeterDirectory.ReadAsync(database, token)).Where(item => kind is null || item.Kind == kind)], token));
    }

    public async Task<OperationResult> GetAsync(Guid equipmentId, CancellationToken token)
    {
        MeterDirectory.Entry? entry = (await MeterDirectory.ReadAsync(database, token))
            .SingleOrDefault(item => item.EquipmentId == equipmentId);
        return entry is null
            ? OperationResult.Missing
            : OperationResult.Completed((await ViewsAsync([entry], token))[0]);
    }

    public async Task<OperationResult> SaveAsync(Guid equipmentId, MeterInput input, CancellationToken token)
    {
        EquipmentItem? equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == equipmentId && item.SubsystemId == MeterCatalog.Subsystem, token);
        if (equipment is null)
        {
            return OperationResult.Missing;
        }

        ValidationFailure failure = await ValidateAsync(equipmentId, input, token);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Meter? meter = await database.Set<Meter>().FindAsync([equipmentId], token);
        if ((meter?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (meter is null)
        {
            meter = new Meter { EquipmentId = equipmentId, Kind = input.Kind! };
            database.Add(meter);
        }

        meter.Kind = input.Kind!;
        meter.ModuleId = input.ModuleId;
        meter.CustomItems = input.Items is not null;
        meter.Revision = input.Revision + 1;

        await using IDbContextTransaction? transaction = await DatabaseWrites.BeginUnlessNestedAsync(database, token);
        await database.Set<MeterItemSelection>().Where(item => item.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        await database.Set<MeterPointItem>().Where(item => item.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        database.AddRange((input.Items ?? []).Distinct()
            .Select(item => new MeterItemSelection { EquipmentId = equipmentId, Usage = Measure, Item = item }));
        database.AddRange((input.Display ?? []).Distinct()
            .Select(item => new MeterItemSelection { EquipmentId = equipmentId, Usage = Display, Item = item }));
        database.AddRange((input.Points ?? [])
            .Select(point => new MeterPointItem { PointId = point.PointId, EquipmentId = equipmentId, Item = point.Item! }));
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        if (transaction is not null)
        {
            await transaction.CommitAsync(token);
        }

        // 類型或量測項目改變時，開著的電表頁與水表頁要重新讀取
        screens.Invalidate();
        return await GetAsync(equipmentId, token);
    }

    private async Task<ValidationFailure> ValidateAsync(Guid equipmentId, MeterInput input, CancellationToken token)
    {
        ValidationFailure failure = new();
        if (input.Revision < 0)
        {
            failure.Add("revision", "修訂號不正確");
        }

        if (!MeterCatalog.IsKind(input.Kind))
        {
            failure.Add("kind", "類型須為電表或水表");
            return failure;
        }

        string[] allowed = MeterCatalog.Items(input.Kind!);
        if (input.Items?.Any(item => !allowed.Contains(item)) == true)
        {
            failure.Add("items", "有不屬於此類型的量測項目");
        }

        if (input.Display is { } display && (display.Length == 0 || display.Any(item => !allowed.Contains(item))))
        {
            failure.Add("display", "卡片至少顯示一個此類型的項目");
        }

        if (input.ModuleId is Guid module && !await database.Set<Device>().AnyAsync(item => item.Id == module, token))
        {
            failure.Add("moduleId", "通訊模組不存在");
        }

        MeterPointInput[] points = input.Points ?? [];
        Guid[] own = await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipmentId)
            .Select(point => point.PointId).ToArrayAsync(token);
        if (points.Any(point => point is null || !own.Contains(point.PointId)))
        {
            failure.Add("points", "點位不屬於這台設備");
        }
        else if (points.Any(point => !allowed.Contains(point.Item))
            || points.DistinctBy(point => point.Item).Count() != points.Length
            || points.DistinctBy(point => point.PointId).Count() != points.Length)
        {
            failure.Add("points", "每個量測項目與點位只能對應一次，且須屬於此類型");
        }

        return failure;
    }

    private async Task<MeterView[]> ViewsAsync(List<MeterDirectory.Entry> entries, CancellationToken token)
    {
        Guid[] ids = [.. entries.Select(entry => entry.EquipmentId)];
        Dictionary<Guid, Meter> meters = await database.Set<Meter>().AsNoTracking()
            .Where(item => ids.Contains(item.EquipmentId)).ToDictionaryAsync(item => item.EquipmentId, token);
        ILookup<(Guid, string), string> items = (await database.Set<MeterItemSelection>().AsNoTracking()
                .Where(item => ids.Contains(item.EquipmentId)).ToListAsync(token))
            .ToLookup(item => (item.EquipmentId, item.Usage), item => item.Item);
        ILookup<Guid, MeterPointItem> points = (await database.Set<MeterPointItem>().AsNoTracking()
                .Where(item => ids.Contains(item.EquipmentId)).ToListAsync(token))
            .ToLookup(item => item.EquipmentId);
        return [.. entries.Select(entry =>
        {
            Meter? meter = meters.GetValueOrDefault(entry.EquipmentId);
            string[] order = MeterCatalog.Items(entry.Kind);
            string[] display = [.. order.Intersect(items[(entry.EquipmentId, Display)])];
            return new MeterView(entry.EquipmentId, entry.Name, meter?.Revision ?? 0, entry.Kind, meter?.ModuleId,
                meter?.CustomItems == true ? [.. order.Intersect(items[(entry.EquipmentId, Measure)])] : null,
                display.Length == 0 ? null : display,
                [.. points[entry.EquipmentId].OrderBy(point => Array.IndexOf(order, point.Item))
                    .Select(point => new MeterPointInput(point.PointId, point.Item))]);
        })];
    }
}
