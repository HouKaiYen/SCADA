using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;

namespace Scada.Server.Modules.Points;

internal sealed class ProtocolPointBindings(ScadaDbContext database, TimeProvider clock)
{
    internal sealed record ModbusAddress(string Area, int Address)
    {
        public override string ToString() => Area + ":" + Address.ToString(CultureInfo.InvariantCulture);
    }

    internal sealed record BacnetAddress(int ObjectType, int ObjectInstance, int PropertyId)
    {
        public override string ToString() => FormattableString.Invariant($"{ObjectType}:{ObjectInstance}:{PropertyId}");
    }

    private sealed record Binding<T>(Guid DeviceId, T Address);

    public async Task<OperationResult> ReadModbusAsync(Guid id, CancellationToken token)
    {
        Binding<ModbusAddress>? binding = await Modbus().Where(row => row.Mapping.PointId == id)
            .Select(row => new Binding<ModbusAddress>(row.Point.DeviceId, new ModbusAddress(row.Mapping.Area, row.Mapping.Address)))
            .SingleOrDefaultAsync(token);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(binding);
    }

    public async Task<OperationResult> ReadBacnetAsync(Guid id, CancellationToken token)
    {
        Binding<BacnetAddress>? binding = await Bacnet().Where(row => row.Mapping.PointId == id)
            .Select(row => new Binding<BacnetAddress>(row.Point.DeviceId,
                new BacnetAddress(row.Mapping.ObjectType, row.Mapping.ObjectInstance, row.Mapping.PropertyId)))
            .SingleOrDefaultAsync(token);
        return binding is null ? OperationResult.Missing : OperationResult.Completed(binding);
    }

    public async Task<OperationResult> RebindModbusAsync(Guid id, ModbusAddress? expected, ModbusAddress? address,
        string actor, CancellationToken token)
    {
        if (expected is null || address is not { Address: >= 0 and <= 65535 }
            || address.Area is not ("coil" or "discreteInput" or "inputRegister" or "holdingRegister"))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_modbus_points IN SHARE ROW EXCLUSIVE MODE", token);
        OperationResult result = await ReadModbusAsync(id, token);
        if (result.Data is not Binding<ModbusAddress> current)
        {
            return result;
        }
        if (current.Address != expected)
        {
            return OperationResult.Conflict;
        }
        if (expected == address)
        {
            return result;
        }
        if (await Modbus().AnyAsync(row => row.Point.DeviceId == current.DeviceId && row.Mapping.PointId != id
            && row.Mapping.Area == address.Area && row.Mapping.Address == address.Address, token))
        {
            return OperationResult.Conflict;
        }

        await database.Set<ModbusPoint>().Where(row => row.PointId == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(row => row.Area, address.Area).SetProperty(row => row.Address, address.Address), token);
        await RecordAsync(id, expected.ToString(), address.ToString(), actor, transaction, token);
        return OperationResult.Completed(current with { Address = address });
    }

    public async Task<OperationResult> RebindBacnetAsync(Guid id, BacnetAddress? expected, BacnetAddress? address,
        string actor, CancellationToken token)
    {
        if (expected is null || address is not
            {
                ObjectType: >= 0 and <= 1023,
                ObjectInstance: >= 0 and <= 4194302, PropertyId: >= 0 and <= 4194303
            })
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_bacnet_points IN SHARE ROW EXCLUSIVE MODE", token);
        OperationResult result = await ReadBacnetAsync(id, token);
        if (result.Data is not Binding<BacnetAddress> current)
        {
            return result;
        }
        if (current.Address != expected)
        {
            return OperationResult.Conflict;
        }
        if (expected == address)
        {
            return result;
        }
        if (await Bacnet().AnyAsync(row => row.Point.DeviceId == current.DeviceId && row.Mapping.PointId != id
            && row.Mapping.ObjectType == address.ObjectType && row.Mapping.ObjectInstance == address.ObjectInstance
            && row.Mapping.PropertyId == address.PropertyId, token))
        {
            return OperationResult.Conflict;
        }

        await database.Set<BacnetPoint>().Where(row => row.PointId == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(row => row.ObjectType, address.ObjectType).SetProperty(row => row.ObjectInstance, address.ObjectInstance)
            .SetProperty(row => row.PropertyId, address.PropertyId), token);
        await RecordAsync(id, expected.ToString(), address.ToString(), actor, transaction, token);
        return OperationResult.Completed(current with { Address = address });
    }

    private async Task RecordAsync(Guid id, string previous, string address, string actor,
        IDbContextTransaction transaction, CancellationToken token)
    {
        database.Add(new PointBindingChange(Guid.NewGuid(), id, previous, address, actor, clock.GetUtcNow()));
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
    }

    private IQueryable<ModbusBinding> Modbus() =>
        from mapping in database.Set<ModbusPoint>()
        join point in database.Set<EquipmentData.Point>() on mapping.PointId equals point.Id
        join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
        where !point.IsCalculated && device.Protocol == "modbus"
        select new ModbusBinding { Mapping = mapping, Point = point };

    private IQueryable<BacnetBinding> Bacnet() =>
        from mapping in database.Set<BacnetPoint>()
        join point in database.Set<EquipmentData.Point>() on mapping.PointId equals point.Id
        join device in database.Set<EquipmentData.Device>() on point.DeviceId equals device.Id
        where !point.IsCalculated && device.Protocol == "bacnetIp"
        select new BacnetBinding { Mapping = mapping, Point = point };

    private sealed class ModbusBinding
    {
        public required ModbusPoint Mapping { get; init; }
        public required EquipmentData.Point Point { get; init; }
    }

    private sealed class BacnetBinding
    {
        public required BacnetPoint Mapping { get; init; }
        public required EquipmentData.Point Point { get; init; }
    }
}
