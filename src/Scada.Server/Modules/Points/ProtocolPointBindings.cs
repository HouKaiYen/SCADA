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

    public async Task<OperationResult> ImportAsync(string protocol, IReadOnlyList<PointBindingImport.Row> rows,
        string? actor, CancellationToken token)
    {
        await using IDbContextTransaction? transaction = actor is null ? null : await database.Database.BeginTransactionAsync(token);
        if (transaction is not null)
        {
            string command = protocol == "modbus" ? "LOCK TABLE scada_modbus_points IN SHARE ROW EXCLUSIVE MODE"
                : "LOCK TABLE scada_bacnet_points IN SHARE ROW EXCLUSIVE MODE";
            await database.Database.ExecuteSqlRawAsync(command, token);
        }

        Guid?[] ids = rows.Select(row => Guid.TryParse(row.PointId, out Guid id) && id != Guid.Empty ? (Guid?)id : null).ToArray();
        HashSet<Guid?> repeated = ids.GroupBy(id => id).Where(group => group.Count() > 1).Select(group => group.Key).ToHashSet();
        (string? Error, Guid? Device, string? Address)[] checks = new (string?, Guid?, string?)[rows.Count];
        for (int i = 0; i < rows.Count; i++)
        {
            if (ids[i] is not Guid id)
            {
                checks[i] = ("invalidRow", null, null);
            }
            else if (repeated.Contains(id))
            {
                checks[i] = ("duplicateRow", null, null);
            }
            else
            {
                OperationResult result = await CheckRowAsync(protocol, rows[i], id, null, token);
                checks[i] = result.Data switch
                {
                    Binding<ModbusAddress> binding => (null, binding.DeviceId, binding.Address.ToString()),
                    Binding<BacnetAddress> binding => (null, binding.DeviceId, binding.Address.ToString()),
                    _ => (result.Status switch
                    {
                        OperationStatus.Missing => "unsupportedPoint",
                        OperationStatus.Conflict => "addressConflict",
                        _ => "invalidRow"
                    }, null, null)
                };
            }
        }

        HashSet<(Guid?, string?)> collisions = checks.Where(check => check.Device.HasValue)
            .GroupBy(check => (check.Device, check.Address)).Where(group => group.Count() > 1)
            .Select(group => group.Key).ToHashSet();
        object[] report = new object[rows.Count];
        bool valid = true;
        for (int i = 0; i < rows.Count; i++)
        {
            string? error = checks[i].Error ?? (collisions.Contains((checks[i].Device, checks[i].Address)) ? "duplicateRow" : null);
            valid &= error is null;
            report[i] = new
            {
                rows[i].RowNumber,
                pointId = ids[i],
                rows[i].ExpectedAddress,
                rows[i].Address,
                error,
                referencesPath = checks[i].Device.HasValue ? $"/api/points/{ids[i]}/references" : null
            };
        }

        if (transaction is not null && valid)
        {
            for (int i = 0; i < rows.Count; i++)
            {
                OperationResult result = await CheckRowAsync(protocol, rows[i], ids[i]!.Value, actor, token);
                if (result.Status != OperationStatus.Completed)
                {
                    return OperationResult.Conflict;
                }
            }
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        object response = new { valid, published = transaction is not null && valid, rows = report };
        return transaction is not null && !valid
            ? new OperationResult(OperationStatus.Conflict, response) : OperationResult.Completed(response);
    }

    private Task<OperationResult> CheckRowAsync(string protocol, PointBindingImport.Row row, Guid id, string? actor,
        CancellationToken token)
    {
        return protocol == "modbus"
            ? CheckModbusAsync(id, ParseModbus(row.ExpectedAddress), ParseModbus(row.Address), actor, token)
            : CheckBacnetAsync(id, ParseBacnet(row.ExpectedAddress), ParseBacnet(row.Address), actor, token);
    }

    private static ModbusAddress? ParseModbus(string input)
    {
        string[] cells = input.Trim().Split(':');
        return cells is [string area, string address] && int.TryParse(address, NumberStyles.None, CultureInfo.InvariantCulture, out int offset)
            ? new ModbusAddress(area, offset) : null;
    }

    private static BacnetAddress? ParseBacnet(string input)
    {
        string[] cells = input.Trim().Split(':');
        return cells is [string type, string instance, string property]
            && int.TryParse(type, NumberStyles.None, CultureInfo.InvariantCulture, out int objectType)
            && int.TryParse(instance, NumberStyles.None, CultureInfo.InvariantCulture, out int objectInstance)
            && int.TryParse(property, NumberStyles.None, CultureInfo.InvariantCulture, out int propertyId)
            ? new BacnetAddress(objectType, objectInstance, propertyId) : null;
    }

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
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_modbus_points IN SHARE ROW EXCLUSIVE MODE", token);
        OperationResult result = await CheckModbusAsync(id, expected, address, actor, token);
        if (result.Status == OperationStatus.Completed)
        {
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        return result;
    }
    private async Task<OperationResult> CheckModbusAsync(Guid id, ModbusAddress? expected, ModbusAddress? address,
        string? actor, CancellationToken token)
    {
        if (expected is null || address is not { Address: >= 0 and <= 65535 }
            || address.Area is not ("coil" or "discreteInput" or "inputRegister" or "holdingRegister"))
        {
            return OperationResult.Invalid;
        }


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

        if (actor is null)
        {
            return OperationResult.Completed(current with { Address = address });
        }

        await database.Set<ModbusPoint>().Where(row => row.PointId == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(row => row.Area, address.Area).SetProperty(row => row.Address, address.Address), token);
        database.Add(new PointBindingChange(Guid.NewGuid(), id, expected.ToString(), address.ToString(), actor, clock.GetUtcNow()));
        return OperationResult.Completed(current with { Address = address });
    }

    public async Task<OperationResult> RebindBacnetAsync(Guid id, BacnetAddress? expected, BacnetAddress? address,
        string actor, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await database.Database.ExecuteSqlRawAsync("LOCK TABLE scada_bacnet_points IN SHARE ROW EXCLUSIVE MODE", token);
        OperationResult result = await CheckBacnetAsync(id, expected, address, actor, token);
        if (result.Status == OperationStatus.Completed)
        {
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        return result;
    }
    private async Task<OperationResult> CheckBacnetAsync(Guid id, BacnetAddress? expected, BacnetAddress? address,
        string? actor, CancellationToken token)
    {
        if (expected is null || address is not
            {
                ObjectType: >= 0 and <= 1023,
                ObjectInstance: >= 0 and <= 4194302, PropertyId: >= 0 and <= 4194303
            })
        {
            return OperationResult.Invalid;
        }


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

        if (actor is null)
        {
            return OperationResult.Completed(current with { Address = address });
        }

        await database.Set<BacnetPoint>().Where(row => row.PointId == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(row => row.ObjectType, address.ObjectType).SetProperty(row => row.ObjectInstance, address.ObjectInstance)
            .SetProperty(row => row.PropertyId, address.PropertyId), token);
        database.Add(new PointBindingChange(Guid.NewGuid(), id, expected.ToString(), address.ToString(), actor, clock.GetUtcNow()));
        return OperationResult.Completed(current with { Address = address });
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
