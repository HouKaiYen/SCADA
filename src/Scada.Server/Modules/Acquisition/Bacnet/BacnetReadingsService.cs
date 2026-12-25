using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Acquisition.Bacnet;

/// <summary>
/// BACnet 設備的物件讀值快照：已啟用物件取採集快取，未啟用物件另做診斷讀取。
/// 結果只回傳，不寫入樣本、不改點位品質、通訊狀態或額度。
/// </summary>
internal sealed class BacnetReadingsService(
    ScadaDbContext database, BacnetDriver bacnet, RawReadingCache cache, TimeProvider clock) : IModuleReadings
{
    /// <summary>連續幾個物件沒有回應就視為設備沒有回應，其餘不再逐一等待逾時。</summary>
    internal const int MaxSilent = 2;

    internal sealed record Reading(
        string Ref, Guid AddressId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTime? ReadAt,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Value,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ReadingFault? Fault);

    public async Task<OperationResult> ReadingsAsync(Guid deviceId, CancellationToken token)
    {
        return await DeviceAsync(deviceId, token) is { } readings
            ? OperationResult.Completed(readings)
            : OperationResult.Missing;
    }

    public async Task<IReadOnlyList<AddressReading>?> ReadAsync(Guid moduleId, CancellationToken token)
    {
        IReadOnlyList<Reading>? readings = await DeviceAsync(moduleId, token);
        return readings?.Select(item => new AddressReading(item.AddressId, item.Value, item.Fault)).ToArray();
    }

    private async Task<IReadOnlyList<Reading>?> DeviceAsync(Guid deviceId, CancellationToken token)
    {
        BacnetDevice? device = await database.Set<BacnetDevice>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.DeviceId == deviceId, token);
        if (device is null)
        {
            return null;
        }

        var objects = await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            where point.DeviceId == deviceId && !point.IsCalculated
            orderby item.ObjectType, item.ObjectInstance
            select new { Object = item, point.Enabled }).ToListAsync(token);
        if (!device.Enabled)
        {
            ReadingFault disabled = new(ReadingFault.Disabled);
            return [.. objects.Select(item => Create(item.Object, null, null, disabled))];
        }

        Dictionary<Guid, Reading> results = [];
        List<BacnetPoint> toRead = [];
        foreach (var item in objects)
        {
            BacnetPoint target = item.Object;
            if (item.Enabled && cache.Latest(target.PointId, target.Area(), target.ObjectInstance) is { } cached)
            {
                results[target.PointId] = Create(target, cached.ReadAt, cached.Value,
                    cached.Failure is { } failure ? ReadingFault.From(failure) : null);
            }
            else
            {
                toRead.Add(target);
            }
        }

        // 驅動為同步讀取，移到背景執行以免佔住要求的執行緒
        await Task.Run(() => Diagnose(device, toRead, results, token), token);
        return [.. objects.Select(item => results[item.Object.PointId])];
    }

    private void Diagnose(
        BacnetDevice device, List<BacnetPoint> toRead, Dictionary<Guid, Reading> results, CancellationToken token)
    {
        int silent = 0;
        ReadingFault? fault = null;
        foreach (BacnetPoint item in toRead)
        {
            double? value = null;
            if (silent < MaxSilent)
            {
                BacnetRead read = bacnet.TryRead(device, item, token);
                value = read.Value;
                fault = read.Failure is { } failure ? ReadingFault.From(failure) : null;
                silent = fault is { Kind: ReadingFault.Timeout or ReadingFault.Offline } ? silent + 1 : 0;
            }

            results[item.PointId] = Create(item, clock.GetUtcNow().UtcDateTime, value, fault);
        }
    }

    private static Reading Create(BacnetPoint item, DateTime? readAt, double? value, ReadingFault? fault) =>
        new(BacnetObjects.Format(item.ObjectType, item.ObjectInstance), item.PointId, readAt, value, fault);
}
