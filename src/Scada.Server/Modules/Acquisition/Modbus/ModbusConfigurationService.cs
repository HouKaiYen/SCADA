using Scada.Server.Modules.Acquisition.Sampling;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Status;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>Modbus 連線、通訊模組（連線下的站號）與通訊位址的設定。位址新增時不啟用，由設備點位使用時才啟用。</summary>
internal sealed partial class ModbusConfigurationService(ScadaDbContext database)
{
    public const string ModuleCategory = "communication-module";
    private const int MaxBatch = 500;
    private const int MaxNameLength = 64;
    private const int MaxNoteLength = 200;

    internal sealed record ConnectionInput(
        Guid? Id, string? Transport, string? Host, int? Port, string? SerialPort, int? BaudRate, int? DataBits,
        string? Parity, int? StopBits, int? TimeoutMs, int? Retries, int? RoundPauseMs = null,
        int? RetryAfterSeconds = null, int? RequestPauseMs = null);

    internal sealed record ModuleInput(string? Name, int? UnitId, Guid? Id = null, int? RegisterBlock = null,
        int? CoilBlock = null);
    internal sealed record RowInput(string? Address, string? Note, Guid? Id = null);
    internal sealed record AddressInput(string? From, string? To, string? Note, RowInput[]? Rows);
    internal sealed record NoteInput(string? Note);

    private static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];
    private static readonly char[] AreaPrefixes = ['0', '1', '3', '4'];

    [GeneratedRegex("^[0134](\\d{4}|\\d{5})$")]
    private static partial Regex ReferencePattern();

    [GeneratedRegex("^COM[1-9]\\d*$")]
    private static partial Regex SerialPortPattern();

    public async Task<OperationResult> ListAsync(CancellationToken token) =>
        OperationResult.Completed(await ReadAsync(token));

    // ---- 連線 ----

    public async Task<OperationResult> CreateConnectionAsync(ConnectionInput input, CancellationToken token)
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

    public async Task<OperationResult> UpdateConnectionAsync(Guid id, ConnectionInput input, CancellationToken token)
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

    public async Task<OperationResult> CreateModuleAsync(Guid connectionId, ModuleInput input, CancellationToken token)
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
            RegisterBlock: input.RegisterBlock, CoilBlock: input.CoilBlock));
        if (await SaveUniqueAsync(null, token) is { } conflict)
        {
            return conflict;
        }

        return OperationResult.Created((await ModulesAsync(token))[device.Id]);
    }

    public async Task<OperationResult> UpdateModuleAsync(Guid id, ModuleInput input, CancellationToken token)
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
            await DeletePointsAsync(pointIds, token);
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

    // ---- 位址 ----

    public async Task<OperationResult> AddressesAsync(Guid moduleId, CancellationToken token)
    {
        if (!await database.Set<ModbusDevice>().AnyAsync(item => item.DeviceId == moduleId, token))
        {
            return OperationResult.Missing;
        }

        var rows = await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where point.DeviceId == moduleId && !point.IsCalculated
            select new { point.Id, address.Area, address.Address, point.Note, point.Enabled }).ToListAsync(token);
        return OperationResult.Completed(rows
            .OrderBy(item => Array.IndexOf(Areas, item.Area)).ThenBy(item => item.Address)
            .Select(item => new
            {
                item.Id,
                moduleId,
                item.Area,
                Offset = item.Address,
                Ref = Format(item.Area, item.Address),
                Note = item.Note ?? "",
                item.Enabled
            }).ToList());
    }

    public async Task<OperationResult> AddAddressesAsync(Guid moduleId, AddressInput input, CancellationToken token)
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
                if (Parse(cell) is not { } parsed)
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
            if (Parse(input.From?.Trim() ?? "") is not { } start)
            {
                failure.Add("from", "位址須為 00001、10001、30001、40001 這類格式");
            }
            else if (Parse(string.IsNullOrWhiteSpace(input.To) ? input.From!.Trim() : input.To.Trim()) is not { } end)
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
            return IdTaken();
        }

        int added = 0;
        foreach ((string area, int offset, string note, Guid? chosen) in wanted)
        {
            if (!existing.Add((area, offset)))
            {
                continue;
            }

            Guid id = chosen is { } picked && picked != Guid.Empty ? picked : Guid.NewGuid();
            database.Add(new Point(id, moduleId, Format(area, offset), false, false, note.Length == 0 ? null : note));
            database.Add(new ModbusPoint(id, area, offset));
            added++;
        }

        await database.SaveChangesAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Completed(new { added, skipped = wanted.Count - added, errors });
    }

    public async Task<OperationResult> UpdateAddressNoteAsync(Guid id, NoteInput input, CancellationToken token)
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

    // ---- 讀取與彙總 ----

    private async Task<object> ConnectionAsync(Guid id, CancellationToken token) =>
        (await ReadAsync(token)).Single(item => item.Id == id);

    private sealed record ConnectionView(Guid Id, string Transport, string? Host, int? Port, string? SerialPort,
        int? BaudRate, int? DataBits, string? Parity, int? StopBits, int TimeoutMs, int Retries, int RoundPauseMs,
        int RetryAfterSeconds, int RequestPauseMs, string Status,
        List<ModuleView> Modules);

    private sealed record ModuleView(Guid Id, string Name, int UnitId, int? RegisterBlock, int? CoilBlock, int AddressCount,
        int UsedCount, string Status);

    private async Task<Dictionary<Guid, ModuleView>> ModulesAsync(CancellationToken token)
    {
        var modules = await (
            from settings in database.Set<ModbusDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on settings.DeviceId equals device.Id
            select new { device.Id, device.Name, settings.UnitId, settings.RegisterBlock, settings.CoilBlock }).ToListAsync(token);
        IReadOnlyDictionary<Guid, DeviceLink> links = await DeviceLink.ReadAsync(
            database, [.. modules.Select(module => module.Id)], token);
        return modules.ToDictionary(module => module.Id, module =>
        {
            DeviceLink link = links.GetValueOrDefault(module.Id, DeviceLink.None);
            return new ModuleView(module.Id, module.Name, module.UnitId, module.RegisterBlock, module.CoilBlock,
                link.Total, link.Used, link.Status);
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

    // ---- 驗證與輔助 ----

    private static (ModbusConnection? Connection, ValidationFailure Failure) Validate(
        ConnectionInput input, Guid id, ModbusConnection? original)
    {
        ValidationFailure failure = new();
        string transport = input.Transport?.Trim() ?? "";
        if (transport is not ("tcp" or "rtu"))
        {
            failure.Add("transport", "通訊類型須為 tcp 或 rtu");
        }
        else if (original is not null && original.Transport != transport)
        {
            failure.Add("transport", "建立後不可變更通訊類型");
        }

        int timeout = input.TimeoutMs ?? 1000;
        int retries = input.Retries ?? 1;
        if (timeout is < 100 or > 10000)
        {
            failure.Add("timeoutMs", "逾時須為 100–10000 毫秒的整數");
        }

        if (retries is < 0 or > 5)
        {
            failure.Add("retries", "重試須為 0–5 次");
        }

        int pause = RoundPause.Validate(input.RoundPauseMs, original?.RoundPauseMs ?? RoundPause.DefaultFor(transport), failure);
        // 沒有送出的欄位保留原設定
        int retryAfter = input.RetryAfterSeconds ?? original?.RetryAfterSeconds ?? ModbusConnection.DefaultRetryAfterSeconds;
        if (retryAfter is < 1 or > ModbusConnection.LongestRetryAfterSeconds)
        {
            failure.Add("retryAfterSeconds", $"斷線後多久再試須為 1–{ModbusConnection.LongestRetryAfterSeconds} 秒的整數");
        }

        int requestPause = input.RequestPauseMs ?? original?.RequestPauseMs ?? 0;
        if (requestPause is < 0 or > ModbusConnection.LongestRequestPauseMs)
        {
            failure.Add("requestPauseMs", $"每次詢問間隔須為 0–{ModbusConnection.LongestRequestPauseMs} 毫秒的整數");
        }

        string? host = null;
        string? serial = null;
        string? parity = null;
        if (transport == "tcp")
        {
            host = input.Host?.Trim().ToLowerInvariant() ?? "";
            if (host.Length == 0)
            {
                failure.Add("host", "IP 不可空白");
            }

            if (input.Port is not (>= 1 and <= 65535))
            {
                failure.Add("port", "連接埠須為 1–65535 的整數");
            }
        }
        else if (transport == "rtu")
        {
            serial = input.SerialPort?.Trim().ToUpperInvariant() ?? "";
            if (!SerialPortPattern().IsMatch(serial))
            {
                failure.Add("serialPort", "序列埠須為 COM1、COM2 這類格式");
            }

            if (input.BaudRate is not > 0)
            {
                failure.Add("baudRate", "鮑率須為正整數");
            }

            if ((input.DataBits ?? 8) != 8)
            {
                failure.Add("dataBits", "資料位元須為 8");
            }

            parity = input.Parity?.Trim().ToLowerInvariant();
            if (parity is not ("none" or "even" or "odd"))
            {
                failure.Add("parity", "同位元須為 none、even 或 odd");
            }

            if (input.StopBits is not (1 or 2))
            {
                failure.Add("stopBits", "停止位元須為 1 或 2");
            }
        }

        if (failure.HasErrors)
        {
            return (null, failure);
        }

        ModbusConnection connection = transport == "tcp"
            ? new(id, "tcp", host, input.Port, null, null, null, null, null, timeout, retries)
            : new(id, "rtu", null, null, serial, input.BaudRate, 8, parity, input.StopBits, timeout, retries);
        return (connection with
        {
            RoundPauseMs = pause,
            RetryAfterSeconds = retryAfter,
            RequestPauseMs = requestPause
        }, failure);
    }

    private static ValidationFailure ValidateModule(ModuleInput input, string transport)
    {
        ValidationFailure failure = new();
        string name = input.Name?.Trim() ?? "";
        if (name.Length == 0)
        {
            failure.Add("name", "模組名稱不可空白");
        }
        else if (name.Length > MaxNameLength)
        {
            failure.Add("name", $"模組名稱不可超過 {MaxNameLength} 字");
        }

        (int low, int high) = transport == "tcp" ? (0, 255) : (1, 247);
        if (input.UnitId is not int unit || unit < low || unit > high)
        {
            failure.Add("unitId", $"Unit ID 須為 {low}–{high} 的整數");
        }

        if (input.RegisterBlock is < 1 or > ModbusDevice.MaxRegisterBlock)
        {
            failure.Add("registerBlock", $"暫存器區塊大小須為 1–{ModbusDevice.MaxRegisterBlock}");
        }

        if (input.CoilBlock is < 1 or > ModbusDevice.MaxCoilBlock)
        {
            failure.Add("coilBlock", $"線圈區塊大小須為 1–{ModbusDevice.MaxCoilBlock}");
        }

        return failure;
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

    private static OperationResult IdTaken() =>
        OperationResult.ConflictBecause("duplicateId", "識別碼已被使用");

    private static OperationResult Duplicate(ModbusConnection connection) =>
        OperationResult.ConflictBecause("duplicateConnection", connection.Transport == "tcp"
            ? $"{connection.Host}:{connection.Port} 已被其他連線使用"
            : $"{connection.SerialPort} 已被其他連線使用");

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

    private async Task DeletePointsAsync(Guid[] pointIds, CancellationToken token)
    {
        await database.RemoveSamplesAsync(pointIds, token);
        await database.Set<ModbusPoint>().Where(item => pointIds.Contains(item.PointId)).ExecuteDeleteAsync(token);
        await database.Set<Point>().Where(item => pointIds.Contains(item.Id)).ExecuteDeleteAsync(token);
    }

    private static string Clean(string? note) => note?.Trim() ?? "";

    /// <summary>解析 5 或 6 碼參考位址：首碼 0／1／3／4 決定區段，其後為自 1 起算的位址。</summary>
    internal static (string Area, int Offset)? Parse(string text)
    {
        if (!ReferencePattern().IsMatch(text))
        {
            return null;
        }

        int number = int.Parse(text.AsSpan(1), CultureInfo.InvariantCulture);
        return number is >= 1 and <= 65536 ? (Areas[Array.IndexOf(AreaPrefixes, text[0])], number - 1) : null;
    }

    internal static string Format(string area, int offset)
    {
        int number = offset + 1;
        return AreaPrefixes[Array.IndexOf(Areas, area)] + number.ToString(number > 9999 ? "D5" : "D4", CultureInfo.InvariantCulture);
    }
}
