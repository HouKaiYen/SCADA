using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Reliability;

namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>一次讀入的全部採集設定；設定沒有變更時各輪採集共用，不重新查詢。</summary>
internal sealed class SamplingPlan
{
    internal sealed record SimulatedTarget(Guid PointId, string Address);

    internal sealed record ModbusTarget(ModbusConnection Connection, ModbusDevice Device, ModbusPoint Point)
    {
        public bool Enabled => Connection.Enabled && Device.Enabled;

        /// <summary>讀取時的通訊設定；讀完時已改過設定的讀值不採用。</summary>
        public object Settings { get; } = (Connection, Device, Point);
    }

    internal sealed record BacnetTarget(BacnetDevice Device, BacnetPoint Point)
    {
        public bool Enabled => Device.Enabled;
        public object Settings { get; } = (Device, Point);
    }

    /// <summary>一個通訊位址：所屬設備、位置與讀取時的通訊設定。</summary>
    internal sealed record AddressTarget(Guid PointId, Guid DeviceId, string Area, int Address, bool Enabled, object Settings);

    internal sealed record DerivedTarget(Guid PointId, PointDecodingRule Rule, Guid[] Sources);

    private sealed record Decoding(PointDecodingConfiguration Configuration);

    public required IReadOnlyList<SimulatedTarget> Simulated { get; init; }

    /// <summary>依連線、站號排序，同一條連線的位址合併讀取。</summary>
    public required IReadOnlyList<ModbusTarget> Modbus { get; init; }

    public required IReadOnlyList<BacnetTarget> Bacnet { get; init; }
    public required IReadOnlyList<DerivedTarget> Derived { get; init; }

    /// <summary>啟用中、但不在本次讀取清單的來源（讀取設定期間才新增或啟用）；使用它們的點位先不計算。</summary>
    public required IReadOnlySet<Guid> Unlisted { get; init; }

    /// <summary>可靠度綁定的點位與心跳間隔；每一筆（含心跳）都要留存，累計時數與缺口判斷依這些紀錄。</summary>
    public required IReadOnlyDictionary<Guid, TimeSpan> Heartbeats { get; init; }

    /// <summary>數值型的量測（暫存器、BACnet 類比物件與數值解碼點位）：只在品質改變時留存。</summary>
    public required IReadOnlySet<Guid> Measurements { get; init; }

    /// <summary>狀態點位（位元、代碼對照、位元組合）：每次變化都留存，在水電表上也不套用週期與門檻。</summary>
    public required IReadOnlySet<Guid> States { get; init; }

    /// <summary>全部通訊位址，包含停用中的。</summary>
    public required IReadOnlyDictionary<Guid, AddressTarget> Addresses { get; init; }

    /// <summary>由各來源換算的點位。</summary>
    public required ILookup<Guid, DerivedTarget> DerivedFrom { get; init; }

    /// <summary>採集期間保持開啟的 TCP 連線；RTU 匯流排每輪用完即放開序列埠。</summary>
    public required IReadOnlySet<Guid> KeptConnections { get; init; }

    /// <summary>採集期間保留連線的 BACnet/IP 設備。</summary>
    public required IReadOnlySet<BacnetDevice> KeptBacnetDevices { get; init; }

    public required IReadOnlyCollection<Guid> ModuleIds { get; init; }

    /// <summary>會寫入讀值的全部點位。</summary>
    public required IReadOnlyCollection<Guid> PointIds { get; init; }

    public static async Task<SamplingPlan> LoadAsync(ScadaDbContext database, CancellationToken token)
    {
        IReadOnlyDictionary<Guid, TimeSpan> heartbeats = await ReliabilityService.HeartbeatIntervalsAsync(database, token);
        List<SimulatedTarget> simulated = await (
            from binding in database.Set<PointBinding>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join device in database.Set<Device>() on point.DeviceId equals device.Id
            where point.Enabled && !point.IsCalculated && device.Protocol == "simulation"
            select new SimulatedTarget(point.Id, binding.Address)).AsNoTracking().ToListAsync(token);
        List<ModbusTarget> modbus = await (
            from binding in database.Set<ModbusPoint>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join equipment in database.Set<Device>() on point.DeviceId equals equipment.Id
            join device in database.Set<ModbusDevice>() on equipment.Id equals device.DeviceId
            join connection in database.Set<ModbusConnection>() on device.ConnectionId equals connection.Id
            where point.Enabled && !point.IsCalculated && equipment.Protocol == "modbus"
            orderby device.ConnectionId, device.UnitId, point.Id
            select new ModbusTarget(connection, device, binding)).AsNoTracking().ToListAsync(token);
        List<BacnetTarget> bacnet = await (
            from binding in database.Set<BacnetPoint>()
            join point in database.Set<Point>() on binding.PointId equals point.Id
            join equipment in database.Set<Device>() on point.DeviceId equals equipment.Id
            join device in database.Set<BacnetDevice>() on equipment.Id equals device.DeviceId
            where point.Enabled && !point.IsCalculated && equipment.Protocol == "bacnetIp"
            select new BacnetTarget(device, binding)).AsNoTracking().ToListAsync(token);
        List<Decoding> decodings = await (
            from configuration in database.Set<PointDecodingConfiguration>()
            join point in database.Set<Point>() on configuration.PointId equals point.Id
            where point.Enabled && point.IsCalculated
            select new Decoding(configuration)).AsNoTracking().ToListAsync(token);

        DerivedTarget[] derived = [.. decodings.Select(item =>
        {
            PointDecodingRule rule = item.Configuration.ReadRule();
            return new DerivedTarget(item.Configuration.PointId, rule, [.. rule.SourceIds()]);
        })];
        HashSet<Guid> addresses = [.. modbus.Select(target => target.Point.PointId), .. bacnet.Select(target => target.Point.PointId)];
        HashSet<Guid> listed = [.. addresses, .. simulated.Select(target => target.PointId)];
        Guid[] missing = [.. derived.SelectMany(target => target.Sources).Where(id => !listed.Contains(id)).Distinct()];
        HashSet<Guid> unlisted = missing.Length == 0 ? [] : [.. await database.Set<Point>()
            .Where(point => missing.Contains(point.Id) && point.Enabled && !point.IsCalculated)
            .Select(point => point.Id).ToListAsync(token)];

        return new SamplingPlan
        {
            Simulated = simulated,
            Modbus = modbus,
            Bacnet = bacnet,
            Derived = derived,
            Unlisted = unlisted,
            Heartbeats = heartbeats,
            Measurements = new HashSet<Guid>(
            [
                .. modbus.Where(target => target.Point.IsRegister()).Select(target => target.Point.PointId),
                .. bacnet.Where(target => target.Point.IsAnalog()).Select(target => target.Point.PointId),
                .. derived.Where(target => target.Rule.IsNumeric()).Select(target => target.PointId)
            ]),
            States = new HashSet<Guid>(derived.Where(target => !target.Rule.IsNumeric()).Select(target => target.PointId)),
            Addresses = modbus.Select(target => new AddressTarget(target.Point.PointId, target.Device.DeviceId,
                    target.Point.Area, target.Point.Address, target.Enabled, target.Settings))
                .Concat(bacnet.Select(target => new AddressTarget(target.Point.PointId, target.Device.DeviceId,
                    target.Point.Area(), target.Point.ObjectInstance, target.Enabled, target.Settings)))
                .ToDictionary(target => target.PointId),
            DerivedFrom = derived.SelectMany(target => target.Sources.Distinct().Select(source => (source, target)))
                .ToLookup(item => item.source, item => item.target),
            KeptConnections = modbus.Where(target => target.Enabled && target.Connection.Transport != "rtu")
                .Select(target => target.Connection.Id).ToHashSet(),
            KeptBacnetDevices = bacnet.Where(target => target.Enabled).Select(target => target.Device).ToHashSet(),
            ModuleIds = new HashSet<Guid>(modbus.Select(target => target.Device.DeviceId)
                .Concat(bacnet.Select(target => target.Device.DeviceId))),
            PointIds = [.. listed, .. derived.Select(target => target.PointId)]
        };
    }
}
