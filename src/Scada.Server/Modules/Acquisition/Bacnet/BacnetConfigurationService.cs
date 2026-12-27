using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Bacnet;

/// <summary>BACnet/IP 設備的設定。</summary>
internal sealed class BacnetConfigurationService(ScadaDbContext database, BacnetObjectService objects)
{
    private const string DeviceCategory = "communication-module";
    private const string Protocol = "bacnetIp";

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
        Guid id = BacnetConfigurationRules.Chosen(input.Id);
        (BacnetDevice? settings, ValidationFailure failure) = BacnetConfigurationRules.Validate(id, input);
        if (settings is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (await database.Set<Device>().AnyAsync(item => item.Id == id, token))
        {
            return BacnetConfigurationRules.IdTaken();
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

        (BacnetDevice? settings, ValidationFailure failure) = BacnetConfigurationRules.Validate(id, input, current);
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
        return await objects.DeleteAsync(pointIds, "此設備的物件仍被其他設定使用，無法刪除。", async () =>
        {
            await database.Set<BacnetDevice>().Where(item => item.DeviceId == id).ExecuteDeleteAsync(token);
            await database.Set<Device>().Where(item => item.Id == id).ExecuteDeleteAsync(token);
        }, token);
    }

    // ---- 讀取與儲存 ----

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
}
