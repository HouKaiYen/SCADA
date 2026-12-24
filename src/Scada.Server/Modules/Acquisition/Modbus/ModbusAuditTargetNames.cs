using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>提供稽核紀錄的 Modbus 連線、模組與位址名稱。</summary>
internal sealed class ModbusAuditTargetNames(ScadaDbContext database) : IAuditTargetNameSource
{
    public IReadOnlyCollection<AuditTargetKind> Kinds { get; } = [AuditTargetKind.Connection, AuditTargetKind.Module, AuditTargetKind.Address];

    public async Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token)
    {
        Guid[] wanted = [.. ids];
        switch (kind)
        {
            case AuditTargetKind.Connection:
                {
                    var rows = await database.Set<ModbusConnection>().AsNoTracking().Where(item => wanted.Contains(item.Id))
                        .Select(item => new { item.Id, item.Host, item.Port, item.SerialPort }).ToListAsync(token);
                    return rows.ToDictionary(row => row.Id, row => row.Host is not null ? $"{row.Host}:{row.Port}" : row.SerialPort ?? "");
                }

            case AuditTargetKind.Module:
                {
                    var rows = await (
                        from device in database.Set<Device>().AsNoTracking()
                        where wanted.Contains(device.Id)
                        join settings in database.Set<ModbusDevice>().AsNoTracking() on device.Id equals settings.DeviceId
                        select new { device.Id, device.Name, settings.UnitId }).ToListAsync(token);
                    return rows.ToDictionary(row => row.Id, row => $"{row.Name}（Unit {row.UnitId}）");
                }

            default:
                {
                    var rows = await (
                        from point in database.Set<Point>().AsNoTracking()
                        where wanted.Contains(point.Id)
                        join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
                        join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
                        select new { point.Id, device.Name, address.Area, address.Address }).ToListAsync(token);
                    return rows.ToDictionary(row => row.Id, row => row.Name + " " + ModbusConfigurationService.Format(row.Area, row.Address));
                }
        }
    }
}
