using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Communication.Bacnet;

/// <summary>提供稽核紀錄的 BACnet 設備與物件名稱。</summary>
internal sealed class BacnetAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.BacnetDevice, AuditTargetKind.BacnetObject];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        if (kind == AuditTargetKind.BacnetDevice)
        {
            var devices = await (
                from device in database.Set<Device>().AsNoTracking()
                where wanted.Contains(device.Id)
                join settings in database.Set<BacnetDevice>().AsNoTracking() on device.Id equals settings.DeviceId
                select new { device.Id, device.Name, settings.Address, settings.Port }).ToListAsync(token);
            return devices.ToDictionary(row => row.Id, row => $"{row.Name}（{row.Address}:{row.Port}）");
        }

        var objects = await (
            from point in database.Set<Point>().AsNoTracking()
            where wanted.Contains(point.Id)
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
            select new { point.Id, device.Name, item.ObjectType, item.ObjectInstance }).ToListAsync(token);
        return objects.ToDictionary(row => row.Id, row => $"{row.Name} {BacnetObjects.Format(row.ObjectType, row.ObjectInstance)}");
    }
}
