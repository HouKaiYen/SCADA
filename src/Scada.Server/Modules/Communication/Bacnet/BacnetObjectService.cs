using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Bacnet;

/// <summary>BACnet/IP 設備底下的物件。新增時不啟用，由設備點位使用時才啟用。</summary>
internal sealed class BacnetObjectService(ScadaDbContext database)
{
    public async Task<OperationResult> ObjectsAsync(Guid deviceId, CancellationToken token)
    {
        if (!await database.Set<BacnetDevice>().AnyAsync(item => item.DeviceId == deviceId, token))
        {
            return OperationResult.Missing;
        }

        var rows = await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            where point.DeviceId == deviceId && !point.IsCalculated && item.PropertyId == BacnetObjects.PresentValue
            select new { point.Id, item.ObjectType, item.ObjectInstance, point.Note, point.Enabled }).ToListAsync(token);
        // 只列出可作為點位的九種類型，依類型與編號排列
        return OperationResult.Completed(BacnetObjects.Kinds.SelectMany(kind => rows
            .Where(row => row.ObjectType == (int)kind.Type).OrderBy(row => row.ObjectInstance)
            .Select(row => new
            {
                row.Id,
                deviceId,
                Type = kind.Area,
                Instance = row.ObjectInstance,
                Ref = BacnetObjects.Format(row.ObjectType, row.ObjectInstance),
                Note = row.Note ?? "",
                row.Enabled
            })).ToList());
    }

    public async Task<OperationResult> AddObjectsAsync(Guid deviceId,
        BacnetConfigurationService.ObjectsInput input, CancellationToken token)
    {
        if (!await database.Set<BacnetDevice>().AnyAsync(item => item.DeviceId == deviceId, token))
        {
            return OperationResult.Missing;
        }

        BacnetConfigurationService.ObjectInput[] objects = input.Objects ?? [];
        ValidationFailure failure = BacnetConfigurationRules.Validate(objects);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Guid[] chosenIds = [.. objects.Select(item => item.Id).OfType<Guid>()];
        if (chosenIds.Distinct().Count() != chosenIds.Length
            || await database.Set<Point>().AnyAsync(point => chosenIds.Contains(point.Id), token))
        {
            return BacnetConfigurationRules.IdTaken();
        }

        HashSet<(int, int)> existing = [.. (await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            where point.DeviceId == deviceId && !point.IsCalculated && item.PropertyId == BacnetObjects.PresentValue
            select new { item.ObjectType, item.ObjectInstance }).ToListAsync(token))
            .Select(item => (item.ObjectType, item.ObjectInstance))];
        int added = 0;
        foreach (BacnetConfigurationService.ObjectInput item in objects)
        {
            (int type, int instance) = ((int)BacnetObjects.ByArea(item.Type)!.Type, item.Instance!.Value);
            if (!existing.Add((type, instance)))
            {
                continue;
            }

            Guid id = BacnetConfigurationRules.Chosen(item.Id);
            database.Add(new Point(id, deviceId, BacnetObjects.Format(type, instance), false, false, BacnetConfigurationRules.NoteOf(item.Note)));
            database.Add(new BacnetPoint(id, type, instance, BacnetObjects.PresentValue));
            added++;
        }

        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Completed(new { added, skipped = objects.Length - added });
    }

    public async Task<OperationResult> UpdateObjectNoteAsync(Guid id, BacnetConfigurationService.NoteInput input, CancellationToken token)
    {
        Point? point = await ObjectAsync(id, token);
        if (point is null)
        {
            return OperationResult.Missing;
        }

        string? note = BacnetConfigurationRules.NoteOf(input.Note);
        if (note?.Length > BacnetConfigurationRules.MaxNoteLength)
        {
            ValidationFailure failure = new();
            failure.Add("note", $"備註不可超過 {BacnetConfigurationRules.MaxNoteLength} 字");
            return OperationResult.Rejected(failure);
        }

        database.Entry(point).CurrentValues.SetValues(point with { Note = note });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed(new { id, note = note ?? "" });
    }

    public async Task<OperationResult> DeleteObjectAsync(Guid id, CancellationToken token)
    {
        Point? point = await ObjectAsync(id, token);
        if (point is null)
        {
            return OperationResult.Missing;
        }

        return point.Enabled
            ? OperationResult.ConflictBecause("inUse", "此物件正被設備點位使用，請先在設備與點位移除。")
            : await DeleteAsync([id], "此物件正被其他設定使用，無法刪除。", () => Task.CompletedTask, token);
    }

    private async Task<Point?> ObjectAsync(Guid id, CancellationToken token) =>
        await database.Set<BacnetPoint>().AnyAsync(item => item.PointId == id, token)
            ? await database.Set<Point>().SingleOrDefaultAsync(point => point.Id == id && !point.IsCalculated, token)
            : null;

    public async Task<OperationResult> DeleteAsync(Guid[] pointIds, string inUse, Func<Task> afterPoints, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        try
        {
            await database.RemoveSamplesAsync(pointIds, token);
            await database.Set<BacnetPoint>().Where(item => pointIds.Contains(item.PointId)).ExecuteDeleteAsync(token);
            await database.Set<Point>().Where(item => pointIds.Contains(item.Id)).ExecuteDeleteAsync(token);
            await afterPoints();
            await transaction.CommitAsync(token);
            return OperationResult.Applied;
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return OperationResult.ConflictBecause("inUse", inUse);
        }
    }
}
