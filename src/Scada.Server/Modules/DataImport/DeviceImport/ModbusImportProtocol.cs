using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Communication.Modbus;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.DataImport.DeviceImport;

internal sealed class ModbusImportProtocol(ScadaDbContext database, ModbusConfigurationService configuration,
    ModbusAddressService addresses)
    : DeviceImportProtocol
{
    private static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    public override string InvalidAddress => "區段或位址不正確";

    public override async Task<Guid?> DeviceAsync(DeviceImportInput input, DeviceImportRun run, CancellationToken token)
    {
        Guid? connectionId = await ConnectionAsync(input.Connection, run, token);
        return connectionId is Guid link ? await ModuleAsync(link, input, run, token) : null;
    }

    public async Task CreateWithAddressesAsync(DeviceImportInput input, ImportModuleAddress[] rows,
        DeviceImportRun run, CancellationToken token)
    {
        if (rows.Length == 0)
        {
            run.Add("addresses", "至少需要一個通訊位址");
            return;
        }

        Dictionary<(string Area, int Offset), string> notes = [];
        for (int i = 0; i < rows.Length; i++)
        {
            if (rows[i] is not { Area: string area, Offset: int offset }
                || !Areas.Contains(area) || offset is < 0 or > 65535)
            {
                run.Add($"addresses[{i}]", $"第 {i + 1} 個通訊位址的區段或位移不正確");
                continue;
            }
            notes.TryAdd((area, offset), "");
        }

        run.ModuleId = await DeviceAsync(input, run, token);
        if (run.ModuleId is Guid id && run.Problems.Count == 0)
        {
            await AddInBatchesAsync(id, notes, result => run.Succeeded(result, "addresses", "通訊位址"), token);
        }
    }

    public override bool Accepts(ImportPoint point) =>
        Areas.Contains(point.Area) && point.Offset >= 0 && point.Offset + Words(point.Settings!.Decode!) <= 65536;

    public override int Words(DecodeInput decode) => decode.Mode == "registers"
        && Enum.TryParse(decode.Format, ignoreCase: true, out RegisterFormat format)
        ? EquipmentPointPlanner.WordCount(format)
        : 1;

    public override string Format(string area, int offset) => ModbusReference.Format(area, offset);

    public override Task<OperationResult> AddAsync(Guid deviceId, (string Area, int Offset, string Note)[] rows,
        CancellationToken token) => addresses.AddAddressesAsync(deviceId,
            new ModbusAddressInput(null, null, null, [.. rows.Select(row =>
                new ModbusAddressRowInput(Format(row.Area, row.Offset), row.Note))]), token);

    public override async Task<Dictionary<(string Area, int Offset), Guid>> AddressesAsync(Guid deviceId,
        CancellationToken token) => (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where point.DeviceId == deviceId && !point.IsCalculated
            select address).ToListAsync(token))
            .ToDictionary(address => (address.Area, address.Address), address => address.PointId);

    private async Task<Guid?> ConnectionAsync(ImportConnection? input, DeviceImportRun run, CancellationToken token)
    {
        if (input?.Id is Guid existing)
        {
            if (await database.Set<ModbusConnection>().AnyAsync(item => item.Id == existing, token))
            {
                return existing;
            }

            run.Add("connection", "通訊連線不存在");
            return null;
        }

        Guid id = Guid.NewGuid();
        OperationResult result = await configuration.CreateConnectionAsync(new ModbusConnectionInput(
            id, "tcp", input?.Host, input?.Port, null, null, null, null, null, null, null), token);
        if (!run.Succeeded(result, "connection", "連線"))
        {
            return null;
        }

        run.Connections++;
        return id;
    }

    private async Task<Guid?> ModuleAsync(Guid connectionId, DeviceImportInput input, DeviceImportRun run, CancellationToken token)
    {
        // 既有模組保留原本的區塊大小
        if (input.Module?.Id is Guid existing)
        {
            if (await database.Set<ModbusDevice>()
                .AnyAsync(item => item.DeviceId == existing && item.ConnectionId == connectionId, token))
            {
                return existing;
            }

            run.Add("module", "通訊模組不存在或不屬於這條連線");
            return null;
        }

        Guid id = Guid.NewGuid();
        OperationResult result = await configuration.CreateModuleAsync(connectionId,
            new ModbusModuleInput(input.Module?.Name, input.Module?.UnitId, id, input.RegisterBlock,
                input.CoilBlock, input.Module?.TemplateName), token);
        if (!run.Succeeded(result, "module", "通訊模組"))
        {
            return null;
        }

        run.Modules++;
        return id;
    }
}
