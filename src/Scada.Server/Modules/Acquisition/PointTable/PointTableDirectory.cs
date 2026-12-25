using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Bacnet;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>點表以名稱表示的子系統、頁面、模組、位址與設備，和資料庫識別碼的對照。</summary>
internal sealed class PointTableDirectory
{
    internal sealed record Module(Guid Id, string Label, bool Bacnet);
    internal sealed record Place(Guid ModuleId, string Area, int Offset);

    public required IReadOnlyList<(string Id, string Name)> Subsystems { get; init; }
    public required IReadOnlyList<SitePage> Pages { get; init; }
    public required IReadOnlyList<Module> Modules { get; init; }
    public required IReadOnlyDictionary<Guid, Place> Addresses { get; init; }
    public required IReadOnlyList<EquipmentItem> Equipment { get; init; }

    public static async Task<PointTableDirectory> LoadAsync(ScadaDbContext database, CancellationToken token)
    {
        List<SiteSubsystem> subsystems = await database.Set<SiteSubsystem>().AsNoTracking()
            .OrderBy(item => item.SortOrder).ThenBy(item => item.Id).ToListAsync(token);
        var modbus = await (
            from module in database.Set<ModbusDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on module.DeviceId equals device.Id
            join connection in database.Set<ModbusConnection>().AsNoTracking() on module.ConnectionId equals connection.Id
            select new { device.Id, device.Name, module.UnitId, connection.Host, connection.Port, connection.SerialPort }).ToListAsync(token);
        var bacnet = await (
            from item in database.Set<BacnetDevice>().AsNoTracking()
            join device in database.Set<Device>().AsNoTracking() on item.DeviceId equals device.Id
            select new { device.Id, device.Name, item.Address, item.Port }).ToListAsync(token);
        (Guid Id, string Name, string Detail, bool Bacnet)[] modules =
        [
            .. modbus.Select(item => (item.Id, item.Name, $"{(item.Host is null ? item.SerialPort : $"{item.Host}:{item.Port}")} 站號 {item.UnitId}", false)),
            .. bacnet.Select(item => (item.Id, item.Name, $"{item.Address}:{item.Port}", true))
        ];
        HashSet<string> repeated = [.. modules.GroupBy(item => item.Name).Where(group => group.Count() > 1).Select(group => group.Key)];

        Dictionary<Guid, Place> addresses = await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
            where !point.IsCalculated
            select new { point.Id, point.DeviceId, address.Area, address.Address })
            .ToDictionaryAsync(item => item.Id, item => new Place(item.DeviceId, item.Area, item.Address), token);
        foreach (var item in await (
            from point in database.Set<Point>().AsNoTracking()
            join address in database.Set<BacnetPoint>().AsNoTracking() on point.Id equals address.PointId
            where !point.IsCalculated && address.PropertyId == BacnetObjects.PresentValue
            select new { point.Id, point.DeviceId, address.ObjectType, address.ObjectInstance }).ToListAsync(token))
        {
            if (BacnetObjects.ByType(item.ObjectType) is { } kind)
            {
                addresses[item.Id] = new Place(item.DeviceId, kind.Area, item.ObjectInstance);
            }
        }

        return new PointTableDirectory
        {
            Subsystems = [.. subsystems.Select(item => (item.Id, SiteConfigurationService.SubsystemNameOf(item.Id)))],
            Pages = await database.Set<SitePage>().AsNoTracking().OrderBy(page => page.SortOrder).ToListAsync(token),
            // 同名的模組加上位置才分得出是哪一個
            Modules = [.. modules.Select(item => new Module(item.Id, repeated.Contains(item.Name) ? $"{item.Name}（{item.Detail}）" : item.Name, item.Bacnet))],
            Addresses = addresses,
            Equipment = await database.Set<EquipmentItem>().AsNoTracking().OrderBy(item => item.Name).ToListAsync(token)
        };
    }

    public string Format(Place place) => Modules.Single(module => module.Id == place.ModuleId).Bacnet
        ? BacnetObjects.Format((int)BacnetObjects.ByArea(place.Area)!.Type, place.Offset)
        : ModbusConfigurationService.Format(place.Area, place.Offset);

    /// <summary>找出一列指的設備；子系統或頁面空白時，設備名稱必須只有一台相符。</summary>
    public EquipmentTarget? Find(PointTableRow row, Action<string> problem)
    {
        string subsystem = row[PointTableColumns.Subsystem], page = row[PointTableColumns.Page], name = row[PointTableColumns.Equipment];
        if (name.Length == 0)
        {
            problem("設備名稱不可空白");
            return null;
        }

        string? subsystemId = Subsystems.FirstOrDefault(item => item.Name == subsystem).Id;
        if (subsystem.Length > 0 && subsystemId is null)
        {
            problem($"沒有子系統「{subsystem}」，請先在「子系統及頁面」啟用");
        }
        SitePage[] pages = [.. Pages.Where(item => item.Name == page)];
        if (page.Length > 0 && pages.Length == 0)
        {
            problem($"沒有頁面「{page}」，請先在「子系統及頁面」新增");
        }
        if (subsystem.Length > 0 && subsystemId is null || page.Length > 0 && pages.Length == 0)
        {
            return null;
        }

        EquipmentItem[] matches = [.. Equipment.Where(item => item.Name == name
            && (subsystemId is null || item.SubsystemId == subsystemId)
            && (page.Length == 0 || pages.Any(entry => entry.Id == item.PageId)))];
        if (matches.Length == 1)
        {
            return new EquipmentTarget(matches[0].Id, name, matches[0].SubsystemId, matches[0].PageId);
        }
        if (matches.Length > 1)
        {
            problem($"有 {matches.Length} 台設備叫「{name}」，請填子系統與頁面");
            return null;
        }
        if (subsystemId is null)
        {
            problem($"沒有設備「{name}」；要新增設備時請填子系統與頁面");
            return null;
        }
        return new EquipmentTarget(null, name, subsystemId, pages.FirstOrDefault()?.Id);
    }
}

/// <summary>一列所屬的設備；Id 為 null 代表要新增。</summary>
internal sealed record EquipmentTarget(Guid? Id, string Name, string SubsystemId, Guid? PageId);
