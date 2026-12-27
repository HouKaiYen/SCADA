using Scada.Server.Modules.Communication.Bacnet;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.DataImport.DeviceImport;

/// <summary>BACnet/IP：點位的 Area 為物件類型、Offset 為物件編號。</summary>
internal sealed class BacnetImportProtocol(ScadaDbContext database, BacnetConfigurationService configuration,
    BacnetObjectService objects)
    : DeviceImportProtocol
{
    public override string InvalidAddress => "物件類型或編號不正確";

    public override async Task<Guid?> DeviceAsync(DeviceImportInput input, DeviceImportRun run, CancellationToken token)
    {
        ImportBacnetDevice wanted = input.Bacnet!;
        if (wanted.Id is Guid existing)
        {
            if (await database.Set<BacnetDevice>().AnyAsync(item => item.DeviceId == existing, token))
            {
                return existing;
            }

            run.Add("bacnet", "BACnet 設備不存在");
            return null;
        }

        Guid id = Guid.NewGuid();
        OperationResult result = await configuration.CreateDeviceAsync(
            new BacnetConfigurationService.DeviceInput(wanted.Name, wanted.Host, wanted.Port, id), token);
        if (!run.Succeeded(result, "bacnet", "BACnet 設備"))
        {
            return null;
        }

        run.Modules++;
        return id;
    }

    public override bool Accepts(ImportPoint point) =>
        BacnetObjects.ByArea(point.Area) is not null && point.Offset is >= 0 and <= BacnetObjects.MaxInstance;

    public override string Format(string area, int offset) =>
        BacnetObjects.Format((int)BacnetObjects.ByArea(area)!.Type, offset);

    public override Task<OperationResult> AddAsync(Guid deviceId, (string Area, int Offset, string Note)[] rows,
        CancellationToken token) => objects.AddObjectsAsync(deviceId,
            new BacnetConfigurationService.ObjectsInput([.. rows.Select(row =>
                new BacnetConfigurationService.ObjectInput(row.Area, row.Offset, row.Note))]), token);

    public override async Task<Dictionary<(string Area, int Offset), Guid>> AddressesAsync(Guid deviceId,
        CancellationToken token) => (await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            where point.DeviceId == deviceId && !point.IsCalculated && item.PropertyId == BacnetObjects.PresentValue
            select item).ToListAsync(token))
            .Where(item => BacnetObjects.ByType(item.ObjectType) is not null)
            .ToDictionary(item => (BacnetObjects.ByType(item.ObjectType)!.Area, item.ObjectInstance), item => item.PointId);
}
