using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>通訊模組底下的 Modbus 位址。新增時不啟用，由設備點位使用時才啟用。</summary>
internal sealed class ModbusAddressService(ScadaDbContext database)
{
    internal sealed record AddressView(Guid Id, Guid ModuleId, string Area, int Offset, string Ref, string Note, bool Enabled);

    private const int MaxBatch = 500;

    private const int MaxNoteLength = 200;

    public async Task<OperationResult> AddressesAsync(Guid moduleId, CancellationToken token)
    {
        if (!await database.Set<ModbusDevice>().AnyAsync(item => item.DeviceId == moduleId, token))
        {
            return OperationResult.Missing;
        }

        return OperationResult.Completed(await ViewsAsync(
            database.Set<Point>().Where(point => point.DeviceId == moduleId), token));
    }

    /// <summary>全部模組的位址，依模組、區段與位址排列；一次取回，請求次數不隨模組數量增加。</summary>
    public async Task<IReadOnlyList<AddressView>> AllAsync(CancellationToken token) =>
        await ViewsAsync(database.Set<Point>(), token);

    private async Task<List<AddressView>> ViewsAsync(IQueryable<Point> points, CancellationToken token)
    {
        var rows = await (
            from point in points.AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where !point.IsCalculated
            select new { point.Id, point.DeviceId, address.Area, address.Address, point.Note, point.Enabled }).ToListAsync(token);
        return [.. rows
            .OrderBy(item => item.DeviceId)
            .ThenBy(item => Array.IndexOf(ModbusReference.Areas, item.Area)).ThenBy(item => item.Address)
            .Select(item => new AddressView(item.Id, item.DeviceId, item.Area, item.Address,
                ModbusReference.Format(item.Area, item.Address), item.Note ?? "", item.Enabled))];
    }

    public async Task<OperationResult> AddAddressesAsync(Guid moduleId, ModbusAddressInput input, CancellationToken token)
    {
        if (!await database.Set<ModbusDevice>().AnyAsync(item => item.DeviceId == moduleId, token))
        {
            return OperationResult.Missing;
        }

        ValidationFailure failure = new();
        List<(string Area, int Offset, string Note, Guid? Id)> wanted = [];
        List<object> errors = [];
        if (input.Rows is { } rows)
        {
            if (rows.Length is 0 or > MaxBatch)
            {
                failure.Add("rows", $"單次最多 {MaxBatch} 個位址");
            }

            for (int index = 0; index < rows.Length && !failure.HasErrors; index++)
            {
                string cell = rows[index]?.Address?.Trim() ?? "";
                if (ModbusReference.Parse(cell) is not { } parsed)
                {
                    if (index != 0)
                    {
                        errors.Add(new { line = index + 1, message = $"位址「{cell}」不正確" });
                    }

                    continue;
                }

                wanted.Add((parsed.Area, parsed.Offset, Clean(rows[index].Note), rows[index].Id));
            }
        }
        else
        {
            string note = Clean(input.Note);
            if (ModbusReference.Parse(input.From?.Trim() ?? "") is not { } start)
            {
                failure.Add("from", "位址須為 00001、10001、30001、40001 這類格式");
            }
            else if (ModbusReference.Parse(string.IsNullOrWhiteSpace(input.To) ? input.From!.Trim() : input.To.Trim()) is not { } end)
            {
                failure.Add("to", "位址須為 00001、10001、30001、40001 這類格式");
            }
            else if (start.Area != end.Area)
            {
                failure.Add("to", "起訖位址須在同一區段（首碼相同）");
            }
            else if (end.Offset < start.Offset)
            {
                failure.Add("to", "結束位址不可小於起始位址");
            }
            else if (end.Offset - start.Offset + 1 > MaxBatch)
            {
                failure.Add("to", $"單次最多 {MaxBatch} 個位址");
            }
            else
            {
                int count = end.Offset - start.Offset + 1;
                wanted.AddRange(Enumerable.Range(start.Offset, count)
                    .Select(offset => (start.Area, offset, count == 1 ? note : "", (Guid?)null)));
            }
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        if (wanted.Any(item => item.Note.Length > MaxNoteLength))
        {
            failure.Add("note", $"備註不可超過 {MaxNoteLength} 字");
            return OperationResult.Rejected(failure);
        }

        HashSet<(string, int)> existing = [.. (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where point.DeviceId == moduleId && !point.IsCalculated
            select new { address.Area, address.Address }).ToListAsync(token)).Select(item => (item.Area, item.Address))];
        Guid[] chosenIds = [.. wanted.Where(item => item.Id is not null).Select(item => item.Id!.Value)];
        if (chosenIds.Length > 0 && (chosenIds.Distinct().Count() != chosenIds.Length
            || await database.Set<Point>().AnyAsync(point => chosenIds.Contains(point.Id), token)))
        {
            return ModbusConfigurationRules.IdTaken();
        }

        int added = 0;
        foreach ((string area, int offset, string note, Guid? chosen) in wanted)
        {
            if (!existing.Add((area, offset)))
            {
                continue;
            }

            Guid id = chosen is { } picked && picked != Guid.Empty ? picked : Guid.NewGuid();
            database.Add(new Point(id, moduleId, ModbusReference.Format(area, offset), false, false, note.Length == 0 ? null : note));
            database.Add(new ModbusPoint(id, area, offset));
            added++;
        }

        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Completed(new { added, skipped = wanted.Count - added, errors });
    }

    public async Task<OperationResult> UpdateAddressNoteAsync(Guid id, ModbusAddressNoteInput input, CancellationToken token)
    {
        Point? point = await database.Set<Point>().SingleOrDefaultAsync(item => item.Id == id && !item.IsCalculated, token);
        if (point is null || !await database.Set<ModbusPoint>().AnyAsync(item => item.PointId == id, token))
        {
            return OperationResult.Missing;
        }

        string note = Clean(input.Note);
        if (note.Length > MaxNoteLength)
        {
            ValidationFailure failure = new();
            failure.Add("note", $"備註不可超過 {MaxNoteLength} 字");
            return OperationResult.Rejected(failure);
        }

        database.Entry(point).CurrentValues.SetValues(point with { Note = note.Length == 0 ? null : note });
        await database.SaveChangesAsync(token);
        return OperationResult.Completed(new { id, note });
    }

    public async Task<OperationResult> DeleteAddressAsync(Guid id, CancellationToken token)
    {
        Point? point = await database.Set<Point>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id && !item.IsCalculated, token);
        if (point is null || !await database.Set<ModbusPoint>().AnyAsync(item => item.PointId == id, token))
        {
            return OperationResult.Missing;
        }

        if (point.Enabled)
        {
            return OperationResult.ConflictBecause("inUse", "此位址正被設備點位使用，請先在設備與點位移除。");
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        try
        {
            await DeletePointsAsync([id], token);
            await transaction.CommitAsync(token);
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return OperationResult.ConflictBecause("inUse", "此位址正被其他設定使用，無法刪除。");
        }

        return OperationResult.Applied;
    }

    public async Task DeletePointsAsync(Guid[] pointIds, CancellationToken token)
    {
        await database.RemoveSamplesAsync(pointIds, token);
        await database.Set<ModbusPoint>().Where(item => pointIds.Contains(item.PointId)).ExecuteDeleteAsync(token);
        await database.Set<Point>().Where(item => pointIds.Contains(item.Id)).ExecuteDeleteAsync(token);
    }

    private static string Clean(string? note) => note?.Trim() ?? "";
}
