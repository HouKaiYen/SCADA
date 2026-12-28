using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Points;
using static Scada.Server.Modules.Communication.Modbus.ModbusConfigurationRules;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>Modbus 連線、通訊模組（連線下的站號）的設定。</summary>
internal sealed class ModbusConfigurationService(ScadaDbContext database, ModbusAddressService addresses)
{
    public const string ModuleCategory = "communication-module";
    public async Task<OperationResult> ListAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

    // ---- 連線 ----

    public async Task<OperationResult> CreateConnectionAsync(ModbusConnectionInput input, CancellationToken token)
    {
        (ModbusConnection? connection, ValidationFailure failure) = Validate(input, input.Id is { } chosen && chosen != Guid.Empty ? chosen : Guid.NewGuid(), null);
        if (connection is not null && await database.Set<ModbusConnection>().AnyAsync(item => item.Id == connection.Id, token))
        {
            return IdTaken();
        }

        if (connection is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (await DuplicateAsync(connection, token) is { } duplicate)
        {
            return duplicate;
        }

        database.Add(connection);
        if (await SaveUniqueAsync(connection, token) is { } conflict)
        {
            return conflict;
        }

        return OperationResult.Created(await ConnectionAsync(connection.Id, token));
    }

    public async Task<OperationResult> UpdateConnectionAsync(Guid id, ModbusConnectionInput input, CancellationToken token)
    {
        ModbusConnection? current = await database.Set<ModbusConnection>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (current is null)
        {
            return OperationResult.Missing;
        }

        (ModbusConnection? connection, ValidationFailure failure) = Validate(input, id, current);
        if (connection is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (await DuplicateAsync(connection, token) is { } duplicate)
        {
            return duplicate;
        }

        database.Entry(current).CurrentValues.SetValues(connection with { Enabled = current.Enabled });
        if (await SaveUniqueAsync(connection, token) is { } conflict)
        {
            return conflict;
        }

        return OperationResult.Completed(await ConnectionAsync(id, token));
    }

    public async Task<OperationResult> DeleteConnectionAsync(Guid id, CancellationToken token)
    {
        ModbusConnection? connection = await database.Set<ModbusConnection>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (connection is null)
        {
            return OperationResult.Missing;
        }

        int modules = await database.Set<ModbusDevice>().CountAsync(item => item.ConnectionId == id, token);
        if (modules > 0)
        {
            return OperationResult.ConflictBecause("hasModules", $"仍有 {modules} 個通訊模組，請先刪除模組。");
        }

        database.Remove(connection);
        await database.SaveChangesAsync(token);
        return OperationResult.Applied;
    }

    // ---- 模組 ----

    public async Task<OperationResult> CreateModuleAsync(Guid connectionId, ModbusModuleInput input, CancellationToken token)
    {
        ModbusConnection? connection = await database.Set<ModbusConnection>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == connectionId, token);
        if (connection is null)
        {
            return OperationResult.Missing;
        }

        ValidationFailure failure = ValidateModule(input, connection.Transport);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        if (await UnitIdConflictAsync(connectionId, input.UnitId!.Value, null, token) is { } duplicate)
        {
            return duplicate;
        }

        Guid moduleId = input.Id is { } chosen && chosen != Guid.Empty ? chosen : Guid.NewGuid();
        if (await database.Set<Device>().AnyAsync(item => item.Id == moduleId, token))
        {
            return IdTaken();
        }

        Device device = new(moduleId, ModuleCategory, input.Name!.Trim(), "modbus");
        database.Add(device);
        database.Add(new ModbusDevice(device.Id, connectionId, connection.Transport, input.UnitId.Value,
            RegisterBlock: input.RegisterBlock, CoilBlock: input.CoilBlock, TemplateName: input.TemplateName));
        if (await SaveUniqueAsync(null, token) is { } conflict)
        {
            return conflict;
        }

        return OperationResult.Created((await ModulesAsync(token))[device.Id]);
    }

    public async Task<OperationResult> UpdateModuleAsync(Guid id, ModbusModuleInput input, CancellationToken token)
    {
        ModbusDevice? settings = await database.Set<ModbusDevice>().SingleOrDefaultAsync(item => item.DeviceId == id, token);
        Device? device = settings is null ? null : await database.Set<Device>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (settings is null || device is null)
        {
            return OperationResult.Missing;
        }

        ValidationFailure failure = ValidateModule(input, settings.Transport);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        if (await UnitIdConflictAsync(settings.ConnectionId, input.UnitId!.Value, id, token) is { } duplicate)
        {
            return duplicate;
        }

        database.Entry(device).CurrentValues.SetValues(device with { Name = input.Name!.Trim() });
        database.Entry(settings).CurrentValues.SetValues(settings with
        {
            UnitId = input.UnitId.Value,
            RegisterBlock = input.RegisterBlock,
            CoilBlock = input.CoilBlock
        });
        if (await SaveUniqueAsync(null, token) is { } conflict)
        {
            return conflict;
        }

        return OperationResult.Completed((await ModulesAsync(token))[id]);
    }

    public async Task<OperationResult> DeleteModuleAsync(Guid id, CancellationToken token)
    {
        ModbusDevice? settings = await database.Set<ModbusDevice>().SingleOrDefaultAsync(item => item.DeviceId == id, token);
        if (settings is null)
        {
            return OperationResult.Missing;
        }

        int used = await database.Set<Point>().CountAsync(
            point => point.DeviceId == id && !point.IsCalculated && point.Enabled, token);
        if (used > 0)
        {
            return OperationResult.ConflictBecause("inUse",
                $"仍有 {used} 個位址正被設備點位使用，請先在設備與點位移除這些點位。");
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        try
        {
            Guid[] pointIds = await database.Set<Point>().Where(point => point.DeviceId == id)
                .Select(point => point.Id).ToArrayAsync(token);
            await addresses.DeletePointsAsync(pointIds, token);
            await database.Set<ModbusDevice>().Where(item => item.DeviceId == id).ExecuteDeleteAsync(token);
            await database.Set<Device>().Where(item => item.Id == id).ExecuteDeleteAsync(token);
            await transaction.CommitAsync(token);
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return OperationResult.ConflictBecause("inUse", "此模組的位址仍被其他設定使用，無法刪除。");
        }

        return OperationResult.Applied;
    }

    // ---- 讀取與彙總 ----

    private async Task<object> ConnectionAsync(Guid id, CancellationToken token) =>
        (await ReadAsync(token)).Single(item => item.Id == id);

    private sealed record ConnectionView(Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
        int? BaudRate, int? DataBits, string? Parity, int? StopBits, int TimeoutMs, int Retries, int RoundPauseMs,
        int RetryAfterSeconds, int RequestPauseMs, string Status,
        List<ModuleView> Modules);

    private sealed record ModuleView(Guid Id, string Name, int UnitId, int? RegisterBlock, int? CoilBlock,
        string? TemplateName, int AddressCount, int UsedCount, string Status);

    private async Task<Dictionary<Guid, ModuleView>> ModulesAsync(CancellationToken token)
    {
        var modules = await (
            from settings in database.Set<ModbusDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            select new { device.Id, device.Name, settings.UnitId, settings.RegisterBlock, settings.CoilBlock, settings.TemplateName })
            .ToListAsync(token);
        IReadOnlyDictionary<Guid, DeviceLink> links = await DeviceLink.ReadAsync(
            database, [.. modules.Select(module => module.Id)], token);
        return modules.ToDictionary(module => module.Id, module =>
        {
            DeviceLink link = links.GetValueOrDefault(module.Id, DeviceLink.None);
            return new ModuleView(module.Id, module.Name, module.UnitId, module.RegisterBlock, module.CoilBlock,
                module.TemplateName, link.Total, link.Used, link.Status);
        });
    }

    private async Task<List<ConnectionView>> ReadAsync(CancellationToken token)
    {
        List<ModbusConnection> connections = await database.Set<ModbusConnection>().AsNoTracking()
            .OrderBy(item => item.Transport).ThenBy(item => item.Host).ThenBy(item => item.Port)
            .ThenBy(item => item.SerialPort).ToListAsync(token);
        Dictionary<Guid, ModuleView> modules = await ModulesAsync(token);
        Dictionary<Guid, Guid> owner = await database.Set<ModbusDevice>().AsNoTracking()
            .ToDictionaryAsync(item => item.DeviceId, item => item.ConnectionId, token);
        return [.. connections.Select(connection =>
        {
            List<ModuleView> own = [.. modules.Values.Where(module => owner[module.Id] == connection.Id)
                .OrderBy(module => module.UnitId).ThenBy(module => module.Name)];
            // 連線的狀態由底下各模組的狀態合併：全部同為一種狀態才維持該狀態，否則部分中斷。
            string[] states = [.. own.Select(module => module.Status).Where(status => status != "noData")];
            string status = states.Length == 0 ? "noData"
                : states.All(state => state == "online") ? "online"
                : states.All(state => state == "offline") ? "offline" : "partial";
            return new ConnectionView(connection.Id, connection.Transport, connection.Host, connection.Port,
                connection.SerialPort, connection.BaudRate, connection.DataBits, connection.Parity,
                connection.StopBits, connection.TimeoutMs, connection.Retries, connection.RoundPauseMs,
                connection.RetryAfterSeconds, connection.RequestPauseMs, status, own);
        })];
    }

    private async Task<OperationResult?> DuplicateAsync(ModbusConnection connection, CancellationToken token)
    {
        bool taken = connection.Transport == "tcp"
            ? await database.Set<ModbusConnection>().AnyAsync(item => item.Id != connection.Id
                && item.Transport == "tcp" && item.Host == connection.Host && item.Port == connection.Port, token)
            : await database.Set<ModbusConnection>().AnyAsync(item => item.Id != connection.Id
                && item.SerialPort == connection.SerialPort, token);
        return taken ? Duplicate(connection) : null;
    }

    private async Task<OperationResult?> UnitIdConflictAsync(Guid connectionId, int unitId, Guid? except, CancellationToken token)
    {
        string? name = await (
            from settings in database.Set<ModbusDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            where settings.ConnectionId == connectionId && settings.UnitId == unitId && settings.DeviceId != except
            select device.Name).FirstOrDefaultAsync(token);
        return name is null
            ? null
            : OperationResult.ConflictBecause("duplicateUnitId", $"Unit ID {unitId} 已被「{name}」使用");
    }

    /// <summary>儲存；同時新增相同的 IP 與埠、序列埠或 Unit ID 時，由資料庫的唯一索引擋下並回覆衝突。</summary>
    private async Task<OperationResult?> SaveUniqueAsync(ModbusConnection? connection, CancellationToken token)
    {
        try
        {
            await database.SaveChangesAsync(token);
            database.ChangeTracker.Clear();
            return null;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        })
        {
            database.ChangeTracker.Clear();
            return connection is null
                ? OperationResult.ConflictBecause("duplicateUnitId", "Unit ID 已被同一連線的其他模組使用")
                : Duplicate(connection);
        }
    }

}
