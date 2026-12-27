using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ValueEncoding;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Targets;

/// <summary>讀取可控制對象：模擬點位、Modbus 與 BACnet 設備點位，以及實際值點位的位址。</summary>
internal static class ControlTargetReader
{
    /// <summary>可寫入的模擬點位：已啟用、非計算點位且設備使用模擬協定。</summary>
    public static Task<Dictionary<Guid, Target>> SimulatedTargetsAsync(ScadaDbContext database, Guid[] points,
        CancellationToken token) =>
        (
            from binding in database.Set<PointBinding>().AsNoTracking()
            join point in database.Set<Point>().AsNoTracking() on binding.PointId equals point.Id
            join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
            where points.Contains(point.Id) && point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new Target(point.Id, device.Id, binding.Address)).ToDictionaryAsync(item => item.PointId, token);

    public static Task<string?> FeedbackAddressAsync(ScadaDbContext database, Guid deviceId, Guid pointId, CancellationToken token) =>
        (from binding in database.Set<PointBinding>().AsNoTracking()
         join point in database.Set<Point>().AsNoTracking() on binding.PointId equals point.Id
         where point.Id == pointId && point.DeviceId == deviceId && point.Enabled && !point.IsCalculated
         select binding.Address).SingleOrDefaultAsync(token);

    /// <summary>
    /// 可控制的設備點位各自接受的動作（pulse 表示按鈕送出）：按鈕只能送出，其他對象的值須符合解碼規則。
    /// 與控制入口讀取相同的資料庫控制設定；不在結果中的點位不是可控制的設備點位。
    /// </summary>
    public static async Task<Dictionary<Guid, Func<bool, double, bool>>> EquipmentActionsAsync(ScadaDbContext database,
        Guid[] ids, CancellationToken token) =>
        (await ModbusTargetsAsync(database, ids, token)).Values.Cast<DeviceTarget>()
            .Concat((await BacnetTargetsAsync(database, ids, token)).Values)
            .ToDictionary(target => target.PointId,
                target => (Func<bool, double, bool>)((pulse, value) =>
                    pulse == target.Pulse && ControlEncoder.Accepts(target.Rule, value)));

    /// <summary>可交還設備自動控制的點位：可控制且使用可寫入的 BACnet 物件。</summary>
    public static async Task<Guid[]> ReleasablePointsAsync(ScadaDbContext database, Guid[] ids, CancellationToken token) =>
        [.. (await BacnetTargetsAsync(database, ids, token)).Keys];

    /// <summary>可控制點位的設定與解碼規則；沒有解碼規則的點位不能控制。</summary>
    private static async Task<List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)>> WritableSettingsAsync(
        ScadaDbContext database, Guid[] ids, CancellationToken token)
    {
        if (ids.Length == 0)
        {
            return [];
        }

        List<EquipmentPoint> settings = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(item => ids.Contains(item.PointId) && item.Writable).ToListAsync(token);
        Guid[] writable = [.. settings.Select(item => item.PointId)];
        Dictionary<Guid, PointDecodingRule> rules = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(item => writable.Contains(item.PointId)).ToListAsync(token))
            .ToDictionary(item => item.PointId, item => item.ReadRule());
        HashSet<Guid> withStates = [.. await database.Set<PointState>().AsNoTracking()
            .Where(item => writable.Contains(item.PointId)).Select(item => item.PointId).Distinct().ToListAsync(token)];
        return [.. settings.Where(setting => rules.ContainsKey(setting.PointId))
            .Select(setting => (setting, rules[setting.PointId], withStates.Contains(setting.PointId)))];
    }

    /// <summary>可寫入的 Modbus 設備點位：解碼規則與起始位址所在的連線與模組。</summary>
    public static async Task<Dictionary<Guid, ModbusTarget>> ModbusTargetsAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)> settings = await WritableSettingsAsync(database, ids, token);
        Guid[] starts = [.. settings.Select(item => item.Rule.Sources[0]).Distinct()];
        var locations = (await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            join module in database.Set<ModbusDevice>().AsNoTracking() on point.DeviceId equals module.DeviceId
            join connection in database.Set<ModbusConnection>().AsNoTracking() on module.ConnectionId equals connection.Id
            where starts.Contains(point.Id) && point.Enabled
            select new { point.Id, address, module, connection }).ToListAsync(token)).ToDictionary(item => item.Id);
        return settings.Where(item => locations.ContainsKey(item.Rule.Sources[0])).ToDictionary(item => item.Setting.PointId,
            item =>
            {
                var location = locations[item.Rule.Sources[0]];
                return new ModbusTarget(item.Setting, item.Rule, location.connection, location.module, location.address,
                    item.HasStates);
            });
    }

    public static async Task<Dictionary<Guid, BacnetTarget>> BacnetTargetsAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        List<(EquipmentPoint Setting, PointDecodingRule Rule, bool HasStates)> settings = await WritableSettingsAsync(database, ids, token);
        Guid[] starts = [.. settings.Select(item => item.Rule.Sources[0]).Distinct()];
        var locations = (await (
            from point in database.Set<Point>().AsNoTracking()
            join item in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals item.PointId
            join device in database.Set<BacnetDevice>().AsNoTracking() on point.DeviceId equals device.DeviceId
            where starts.Contains(point.Id) && point.Enabled
            select new { point.Id, item, device }).ToListAsync(token))
            .Where(location => BacnetObjects.ByType(location.item.ObjectType)?.Writable == true)
            .ToDictionary(location => location.Id);
        return settings.Where(item => locations.ContainsKey(item.Rule.Sources[0])).ToDictionary(item => item.Setting.PointId,
            item =>
            {
                var location = locations[item.Rule.Sources[0]];
                return new BacnetTarget(item.Setting, item.Rule, location.device, location.item, item.HasStates);
            });
    }
}
