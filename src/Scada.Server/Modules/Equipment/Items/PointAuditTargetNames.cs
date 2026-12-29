using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;

namespace Scada.Server.Modules.Equipment.Items;

/// <summary>提供稽核紀錄的點位名稱：所屬設備（沒有則為模組）／點位。</summary>
internal sealed class PointAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.Point];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        var rows = await (
            from point in database.Set<Point>().AsNoTracking()
            where wanted.Contains(point.Id)
            join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
            join link in database.Set<EquipmentPoint>().AsNoTracking() on point.Id equals link.PointId into links
            from link in links.DefaultIfEmpty()
            join owner in database.Set<EquipmentItem>().AsNoTracking() on link.EquipmentId equals owner.Id into owners
            from owner in owners.DefaultIfEmpty()
            select new { point.Id, PointName = point.Name, DeviceName = device.Name, EquipmentName = owner == null ? null : owner.Name })
            .ToListAsync(token);
        return rows.ToDictionary(row => row.Id, row => (row.EquipmentName ?? row.DeviceName) + " / " + row.PointName);
    }
}
