using Scada.Server.Modules.Equipment.PointSettings;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.DeviceImport;

internal sealed class ModbusImportProtocol(ScadaDbContext database, ModbusConfigurationService configuration)
    : DeviceImportProtocol
{
    private static readonly string[] Areas = ["coil", "discreteInput", "inputRegister", "holdingRegister"];

    public override string InvalidAddress => "區段或位址不正確";

    public override async Task<Guid?> DeviceAsync(DeviceImportInput input, DeviceImportRun run, CancellationToken token)
    {
        Guid? connectionId = await ConnectionAsync(input.Connection, run, token);
        return connectionId is Guid link ? await ModuleAsync(link, input, run, token) : null;
    }

    public override bool Accepts(ImportPoint point) =>
        Areas.Contains(point.Area) && point.Offset >= 0 && point.Offset + Words(point.Settings!.Decode!) <= 65536;

    public override int Words(DecodeInput decode) => decode.Mode == "registers"
        && Enum.TryParse(decode.Format, ignoreCase: true, out RegisterFormat format)
        ? EquipmentPointPlanner.WordCount(format)
        : 1;

    public override string Format(string area, int offset) => ModbusConfigurationService.Format(area, offset);

    public override Task<OperationResult> AddAsync(Guid deviceId, (string Area, int Offset, string Note)[] rows,
        CancellationToken token) => configuration.AddAddressesAsync(deviceId,
            new ModbusConfigurationService.AddressInput(null, null, null, [.. rows.Select(row =>
                new ModbusConfigurationService.RowInput(Format(row.Area, row.Offset), row.Note))]), token);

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
        OperationResult result = await configuration.CreateConnectionAsync(new ModbusConfigurationService.ConnectionInput(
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
            new ModbusConfigurationService.ModuleInput(input.Module?.Name, input.Module?.UnitId, id, input.RegisterBlock,
                input.CoilBlock), token);
        if (!run.Succeeded(result, "module", "通訊模組"))
        {
            return null;
        }

        run.Modules++;
        return id;
    }
}
