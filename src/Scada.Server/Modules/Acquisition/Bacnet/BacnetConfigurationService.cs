using Scada.Server.Modules.Acquisition.Sampling;
using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Bacnet;

/// <summary>BACnet/IP 設備與其物件的設定。物件新增時不啟用，由設備點位使用時才啟用。</summary>
internal sealed class BacnetConfigurationService(ScadaDbContext database)
{
    private const string DeviceCategory = "communication-module";
    private const string Protocol = "bacnetIp";
    private const int DefaultPort = 47808;
    private const int MaxBatch = 500;
    private const int MaxNameLength = 64;
    private const int MaxNoteLength = 200;

    internal sealed record DeviceInput(string? Name, string? Host, int? Port, Guid? Id = null, int? RoundPauseMs = null);
    internal sealed record ObjectInput(string? Type, int? Instance, string? Note, Guid? Id = null);
    internal sealed record ObjectsInput(ObjectInput[]? Objects);
    internal sealed record NoteInput(string? Note);

    private sealed record DeviceView(
        Guid Id, string Name, string Host, int Port, int RoundPauseMs, int ObjectCount, int UsedCount, string Status);

    // ---- 設備 ----

    public async Task<OperationResult> ListAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(null, token));

    public async Task<OperationResult> CreateDeviceAsync(DeviceInput input, CancellationToken token)
    {
        Guid id = Chosen(input.Id);
        (BacnetDevice? settings, ValidationFailure failure) = Validate(id, input);
        if (settings is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (await database.Set<Device>().AnyAsync(item => item.Id == id, token))
        {
            return IdTaken();
        }

        if (await EndpointConflictAsync(settings, token) is { } duplicate)
        {
            return duplicate;
        }

        database.Add(new Device(id, DeviceCategory, input.Name!.Trim(), Protocol));
        database.Add(settings);
        return await SaveUniqueAsync(settings, token) ?? OperationResult.Created((await ReadAsync(id, token)).Single());
    }

    public async Task<OperationResult> UpdateDeviceAsync(Guid id, DeviceInput input, CancellationToken token)
    {
        BacnetDevice? current = await database.Set<BacnetDevice>().SingleOrDefaultAsync(item => item.DeviceId == id, token);
        if (current is null)
        {
            return OperationResult.Missing;
        }

        (BacnetDevice? settings, ValidationFailure failure) = Validate(id, input, current);
        if (settings is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (await EndpointConflictAsync(settings, token) is { } duplicate)
        {
            return duplicate;
        }

        Device device = await database.Set<Device>().SingleAsync(item => item.Id == id, token);
        database.Entry(device).CurrentValues.SetValues(device with { Name = input.Name!.Trim() });
        // 修改連線位址不改啟用旗標
        database.Entry(current).CurrentValues.SetValues(settings with { Enabled = current.Enabled });
        return await SaveUniqueAsync(settings, token) ?? OperationResult.Completed((await ReadAsync(id, token)).Single());
    }

    public async Task<OperationResult> DeleteDeviceAsync(Guid id, CancellationToken token)
    {
        if (!await database.Set<BacnetDevice>().AnyAsync(item => item.DeviceId == id, token))
        {
            return OperationResult.Missing;
        }

        int used = await database.Set<Point>().CountAsync(
            point => point.DeviceId == id && !point.IsCalculated && point.Enabled, token);
        if (used > 0)
        {
            return OperationResult.ConflictBecause("inUse",
                $"仍有 {used} 個物件正被設備點位使用，請先在設備與點位移除這些點位。");
        }

        Guid[] pointIds = await database.Set<Point>().Where(point => point.DeviceId == id)
            .Select(point => point.Id).ToArrayAsync(token);
        return await DeleteAsync(pointIds, "此設備的物件仍被其他設定使用，無法刪除。", async () =>
        {
            await database.Set<BacnetDevice>().Where(item => item.DeviceId == id).ExecuteDeleteAsync(token);
            await database.Set<Device>().Where(item => item.Id == id).ExecuteDeleteAsync(token);
        }, token);
    }

    // ---- 物件 ----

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

    public async Task<OperationResult> AddObjectsAsync(Guid deviceId, ObjectsInput input, CancellationToken token)
    {
        if (!await database.Set<BacnetDevice>().AnyAsync(item => item.DeviceId == deviceId, token))
        {
            return OperationResult.Missing;
        }

        ObjectInput[] objects = input.Objects ?? [];
        ValidationFailure failure = Validate(objects);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        Guid[] chosenIds = [.. objects.Select(item => item.Id).OfType<Guid>()];
        if (chosenIds.Distinct().Count() != chosenIds.Length
            || await database.Set<Point>().AnyAsync(point => chosenIds.Contains(point.Id), token))
        {
            return IdTaken();
        }

        HashSet<(int, int)> existing = [.. (await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            where point.DeviceId == deviceId && !point.IsCalculated && item.PropertyId == BacnetObjects.PresentValue
            select new { item.ObjectType, item.ObjectInstance }).ToListAsync(token))
            .Select(item => (item.ObjectType, item.ObjectInstance))];
        int added = 0;
        foreach (ObjectInput item in objects)
        {
            (int type, int instance) = ((int)BacnetObjects.ByArea(item.Type)!.Type, item.Instance!.Value);
            if (!existing.Add((type, instance)))
            {
                continue;
            }

            Guid id = Chosen(item.Id);
            database.Add(new Point(id, deviceId, BacnetObjects.Format(type, instance), false, false, NoteOf(item.Note)));
            database.Add(new BacnetPoint(id, type, instance, BacnetObjects.PresentValue));
            added++;
        }

        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Completed(new { added, skipped = objects.Length - added });
    }

    public async Task<OperationResult> UpdateObjectNoteAsync(Guid id, NoteInput input, CancellationToken token)
    {
        Point? point = await ObjectAsync(id, token);
        if (point is null)
        {
            return OperationResult.Missing;
        }

        string? note = NoteOf(input.Note);
        if (note?.Length > MaxNoteLength)
        {
            ValidationFailure failure = new();
            failure.Add("note", $"備註不可超過 {MaxNoteLength} 字");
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

    // ---- 讀取、驗證與輔助 ----

    private async Task<List<DeviceView>> ReadAsync(Guid? only, CancellationToken token)
    {
        var devices = await (
            from settings in database.Set<BacnetDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            where only == null || device.Id == only
            orderby device.Name, device.Id
            select new { device.Id, device.Name, settings.Address, settings.Port, settings.RoundPauseMs }).ToListAsync(token);
        IReadOnlyDictionary<Guid, DeviceLink> links = await DeviceLink.ReadAsync(
            database, [.. devices.Select(device => device.Id)], token);
        return [.. devices.Select(device =>
        {
            DeviceLink link = links.GetValueOrDefault(device.Id, DeviceLink.None);
            return new DeviceView(device.Id, device.Name, device.Address.ToString(), device.Port, device.RoundPauseMs,
                link.Total, link.Used, link.Status);
        })];
    }

    private async Task<Point?> ObjectAsync(Guid id, CancellationToken token) =>
        await database.Set<BacnetPoint>().AnyAsync(item => item.PointId == id, token)
            ? await database.Set<Point>().SingleOrDefaultAsync(point => point.Id == id && !point.IsCalculated, token)
            : null;

    private static (BacnetDevice? Settings, ValidationFailure Failure) Validate(Guid id, DeviceInput input,
        BacnetDevice? original = null)
    {
        ValidationFailure failure = new();
        string name = input.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            failure.Add("name", "設備名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            failure.Add("name", $"設備名稱不可超過 {MaxNameLength} 字");
        }

        string host = input.Host?.Trim() ?? "";
        // IPAddress 會接受 10.1 這類簡寫，須與原文一致才是完整的四段位址
        if (!IPAddress.TryParse(host, out IPAddress? address) || address.AddressFamily != AddressFamily.InterNetwork
            || address.ToString() != host)
        {
            failure.Add("host", "IP 須為 192.168.1.10 這類格式");
        }

        int port = input.Port ?? DefaultPort;
        if (port is < 1 or > 65535)
        {
            failure.Add("port", "連接埠須為 1–65535 的整數");
        }

        int pause = RoundPause.Validate(input.RoundPauseMs, original?.RoundPauseMs ?? RoundPause.Network, failure);
        return failure.HasErrors ? (null, failure) : (new BacnetDevice(id, address!, port) { RoundPauseMs = pause }, failure);
    }

    private static ValidationFailure Validate(ObjectInput[] objects)
    {
        ValidationFailure failure = new();
        if (objects.Length is 0 or > MaxBatch)
        {
            failure.Add("objects", $"單次須為 1–{MaxBatch} 個物件");
            return failure;
        }

        for (int index = 0; index < objects.Length; index++)
        {
            ObjectInput? item = objects[index];
            if (BacnetObjects.ByArea(item?.Type) is null)
            {
                failure.Add($"objects[{index}].type", "不支援的物件類型");
            }
            else if (item!.Instance is not (>= 0 and <= BacnetObjects.MaxInstance))
            {
                failure.Add($"objects[{index}].instance", $"物件編號須為 0–{BacnetObjects.MaxInstance} 的整數");
            }
            else if (NoteOf(item.Note)?.Length > MaxNoteLength)
            {
                failure.Add($"objects[{index}].note", $"備註不可超過 {MaxNoteLength} 字");
            }
        }

        return failure;
    }

    private async Task<OperationResult?> EndpointConflictAsync(BacnetDevice settings, CancellationToken token)
    {
        string? name = await (
            from other in database.Set<BacnetDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on other.DeviceId equals device.Id
            where other.DeviceId != settings.DeviceId && other.Address == settings.Address && other.Port == settings.Port
            select device.Name).FirstOrDefaultAsync(token);
        return name is null ? null : OperationResult.ConflictBecause("duplicateEndpoint",
            $"{settings.Address}:{settings.Port} 已被「{name}」使用");
    }

    /// <summary>儲存；同時新增相同的 IP 與埠時，由資料庫的唯一索引擋下並回覆衝突。</summary>
    private async Task<OperationResult?> SaveUniqueAsync(BacnetDevice settings, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            return null;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        })
        {
            return OperationResult.ConflictBecause("duplicateEndpoint",
                $"{settings.Address}:{settings.Port} 已被其他 BACnet 設備使用");
        }
        finally
        {
            database.ChangeTracker.Clear();
        }
    }

    private async Task<OperationResult> DeleteAsync(Guid[] pointIds, string inUse, Func<Task> afterPoints, CancellationToken token)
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

    private static OperationResult IdTaken() => OperationResult.ConflictBecause("duplicateId", "識別碼已被使用");

    private static Guid Chosen(Guid? id) => id is { } chosen && chosen != Guid.Empty ? chosen : Guid.NewGuid();

    private static string? NoteOf(string? note) => string.IsNullOrWhiteSpace(note) ? null : note.Trim();
}
