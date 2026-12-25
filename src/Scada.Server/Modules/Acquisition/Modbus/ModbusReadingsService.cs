using System.Net.Sockets;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using NModbus;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Modbus;

/// <summary>
/// 模組位址原始值快照：已啟用位址取採集快取，未啟用位址經連線讀取佇列做診斷讀取。
/// 結果只回傳，不寫入樣本、不改點位品質、通訊狀態或額度。
/// </summary>
internal sealed class ModbusReadingsService(
    ScadaDbContext database, ModbusDriver modbus, RawReadingCache cache, TimeProvider clock) : IModuleReadings
{
    /// <summary>一次診斷讀取最多合併的相鄰位址數（模組各自的區塊大小設定於範本匯入功能完成後改用）。</summary>
    internal const int BlockSize = 16;

    /// <summary>指定區段時一次最多讀取的位址數。</summary>
    internal const int MaxSegment = 4;

    private static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    internal sealed record Reading(
        string Ref, string Area, int Offset,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? AddressId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTime? ReadAt,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Value,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ReadingFault? Fault);

    private sealed record Slot(string Area, int Offset, Guid? PointId, bool Enabled);

    public async Task<OperationResult> ReadingsAsync(
        Guid moduleId, string? area, int? offset, int? count, CancellationToken token)
    {
        ValidationFailure failure = Validate(area, offset, count);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        return await ModuleAsync(moduleId, area, offset, count, token) is { } readings
            ? OperationResult.Completed(readings)
            : OperationResult.Missing;
    }

    public async Task<IReadOnlyList<AddressReading>?> ReadAsync(Guid moduleId, CancellationToken token)
    {
        IReadOnlyList<Reading>? readings = await ModuleAsync(moduleId, null, null, null, token);
        return readings?.Where(item => item.AddressId is not null)
            .Select(item => new AddressReading(item.AddressId!.Value, item.Value, item.Fault)).ToArray();
    }

    /// <summary>模組全部位址或指定區段的原始值；模組不存在時回傳 null。參數須已驗證。</summary>
    public async Task<IReadOnlyList<Reading>?> ModuleAsync(
        Guid moduleId, string? area, int? offset, int? count, CancellationToken token)
    {
        var module = await (
            from device in database.Set<ModbusDevice>().AsNoTracking()
            join connection in database.Set<ModbusConnection>().AsNoTracking() on device.ConnectionId equals connection.Id
            where device.DeviceId == moduleId
            select new { Device = device, Connection = connection }).SingleOrDefaultAsync(token);
        if (module is null)
        {
            return null;
        }

        List<Slot> slots = await SlotsAsync(moduleId, area, offset, count, token);
        Dictionary<(string Area, int Offset), Reading> results = [];
        List<Slot> toRead = [];
        foreach (Slot slot in slots)
        {
            if (slot.PointId is null)
            {
                results[(slot.Area, slot.Offset)] = Fault(slot, null, ReadingFault.NotCreated, null);
            }
            else if (!module.Connection.Enabled || !module.Device.Enabled)
            {
                results[(slot.Area, slot.Offset)] = Fault(slot, null, ReadingFault.Disabled, null);
            }
            else if (slot.Enabled && cache.Latest(slot.PointId.Value, slot.Area, slot.Offset) is { } cached)
            {
                results[(slot.Area, slot.Offset)] = cached.Failure is { } failed
                    ? Fault(slot, cached.ReadAt, ReadingFault.From(failed).Kind, ReadingFault.From(failed).Code)
                    : Value(slot, cached.ReadAt, (int)cached.Value!.Value);
            }
            else
            {
                toRead.Add(slot);
            }
        }

        await DiagnoseAsync(module.Connection, module.Device, toRead, results, token);
        return slots.Select(slot => results[(slot.Area, slot.Offset)]).ToArray();
    }

    private static ValidationFailure Validate(string? area, int? offset, int? count)
    {
        ValidationFailure failure = new();
        if (area is null && offset is null && count is null)
        {
            return failure;
        }

        if (area is null || !Areas.Contains(area))
        {
            failure.Add("area", "區段須為 coil、discreteInput、inputRegister 或 holdingRegister");
        }

        if (offset is not (>= 0 and <= 65535))
        {
            failure.Add("offset", "起始偏移須為 0–65535 的整數");
        }

        if (count is not (>= 1 and <= MaxSegment))
        {
            failure.Add("count", $"位址數須為 1–{MaxSegment}");
        }
        else if (offset is { } start && start + count.Value > 65536)
        {
            failure.Add("count", "讀取範圍超出 65535");
        }

        return failure;
    }

    private async Task<List<Slot>> SlotsAsync(Guid moduleId, string? area, int? offset, int? count, CancellationToken token)
    {
        var rows = await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where point.DeviceId == moduleId && !point.IsCalculated
            select new { point.Id, address.Area, address.Address, point.Enabled }).ToListAsync(token);
        if (area is not null)
        {
            Dictionary<int, Slot> existing = rows.Where(row => row.Area == area)
                .ToDictionary(row => row.Address, row => new Slot(row.Area, row.Address, row.Id, row.Enabled));
            return [.. Enumerable.Range(offset!.Value, count!.Value).Select(position =>
                existing.GetValueOrDefault(position) ?? new Slot(area, position, null, false))];
        }

        return [.. rows.OrderBy(row => Array.IndexOf(Areas, row.Area)).ThenBy(row => row.Address)
            .Select(row => new Slot(row.Area, row.Address, row.Id, row.Enabled))];
    }

    private async Task DiagnoseAsync(ModbusConnection connection, ModbusDevice device, List<Slot> toRead,
        Dictionary<(string Area, int Offset), Reading> results, CancellationToken token)
    {
        ReadingFault? unreachable = null;
        foreach (IGrouping<string, Slot> group in toRead.GroupBy(slot => slot.Area).OrderBy(g => Array.IndexOf(Areas, g.Key)))
        {
            Dictionary<int, Slot> byOffset = group.ToDictionary(slot => slot.Offset);
            foreach ((int start, int length) in ReadingBlocks.Plan(byOffset.Keys, BlockSize))
            {
                Slot[] block = [.. Enumerable.Range(start, length).Select(position => byOffset[position])];
                if (unreachable is not null)
                {
                    // 連不上或逾時：同一模組的其餘位址不再逐一等待逾時
                    Mark(block, unreachable, results);
                    continue;
                }

                ReadingFault? fault = await ReadBlockAsync(connection, device, group.Key, start, block, results, token);
                if (fault is { Kind: ReadingFault.Timeout or ReadingFault.Offline })
                {
                    unreachable = fault;
                }
            }
        }
    }

    /// <summary>讀取一段位址；整段回應例外碼時改為逐一讀取，找出失敗的位址。回傳讓後續讀取不必再試的原因（連不上或逾時）。</summary>
    private async Task<ReadingFault?> ReadBlockAsync(ModbusConnection connection, ModbusDevice device, string area, int start,
        Slot[] block, Dictionary<(string Area, int Offset), Reading> results, CancellationToken token)
    {
        try
        {
            int[] values = await modbus.ReadBlockAsync(connection, device, area, start, block.Length, token);
            DateTime readAt = clock.GetUtcNow().UtcDateTime;
            for (int index = 0; index < block.Length; index++)
            {
                results[(area, block[index].Offset)] = Value(block[index], readAt, values[index]);
            }

            return null;
        }
        catch (Exception error) when (error is IOException or SocketException or TimeoutException
            or UnauthorizedAccessException or SlaveException)
        {
            ReadingFault fault = ReadingFault.From(ModbusFailure.Classify(error));
            if (fault.Kind == ReadingFault.Exception && block.Length > 1)
            {
                ReadingFault? unreachable = null;
                foreach (Slot slot in block)
                {
                    if (unreachable is not null)
                    {
                        Mark([slot], unreachable, results);
                        continue;
                    }

                    ReadingFault? single = await ReadBlockAsync(connection, device, area, slot.Offset, [slot], results, token);
                    if (single is { Kind: ReadingFault.Timeout or ReadingFault.Offline })
                    {
                        unreachable = single;
                    }
                }

                return unreachable;
            }

            Mark(block, fault, results);
            return fault;
        }
    }

    private void Mark(Slot[] block, ReadingFault fault, Dictionary<(string Area, int Offset), Reading> results)
    {
        DateTime readAt = clock.GetUtcNow().UtcDateTime;
        foreach (Slot slot in block)
        {
            results[(slot.Area, slot.Offset)] = Fault(slot, readAt, fault.Kind, fault.Code);
        }
    }

    private static Reading Value(Slot slot, DateTime readAt, int value) =>
        new(Reference(slot), slot.Area, slot.Offset, slot.PointId, readAt, value, null);

    private static Reading Fault(Slot slot, DateTime? readAt, string kind, int? code) =>
        new(Reference(slot), slot.Area, slot.Offset, slot.PointId, readAt, null, new ReadingFault(kind, code));

    private static string Reference(Slot slot) => ModbusConfigurationService.Format(slot.Area, slot.Offset);
}
