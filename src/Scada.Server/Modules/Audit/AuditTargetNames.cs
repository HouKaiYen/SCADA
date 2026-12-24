using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Interlocks;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Audit;

/// <summary>查詢紀錄時把稽核對象的識別碼換成目前的名稱；名稱不隨紀錄儲存，改名後舊紀錄也顯示新名稱。每種對象只查一次資料庫。</summary>
internal sealed class AuditTargetNames(ScadaDbContext database)
{
    internal enum Kind { Equipment, Point, Connection, Module, Address, Schedule, Interlock }

    /// <summary>沒有識別碼的固定對象（稽核屬性預設的對象代碼）及其中文名稱。</summary>
    private static readonly Dictionary<string, string> FixedNames = new()
    {
        ["site-configuration"] = "案場配置",
        ["site-plan"] = "平面圖",
        ["equipment"] = "設備",
        ["modbus-connection"] = "Modbus 連線",
        ["modbus-module"] = "Modbus 模組",
        ["modbus-address"] = "Modbus 位址",
        ["graphic-page"] = "圖控頁面",
        ["graphic-pages"] = "全部圖控頁面",
        ["graphic-settings"] = "圖控設定",
        ["offline-license"] = "離線授權",
        ["point-batch"] = "點位批次",
        ["point-bindings"] = "點位綁定",
        ["local-accounts"] = "本機帳號",
        ["initial-administrator"] = "初始管理員",
        ["roles"] = "角色",
        ["initial-password-changed"] = "初始密碼已更換"
    };

    /// <summary>操作的識別碼指向哪一種對象；不屬於可查名稱的操作回傳空值。</summary>
    internal static Kind? KindOf(string operation) => operation switch
    {
        "equipment.update" or "equipment.delete" or "equipment.points.publish" => Kind.Equipment,
        "point.decode" or "point.rebind" or "control.execute" or "control.arming" => Kind.Point,
        // 新增模組時路由上的識別碼是所屬連線，新增位址時是所屬模組
        "acquisition.connection.update" or "acquisition.connection.delete" or "acquisition.module.create"
            or "acquisition.connection.disable" or "acquisition.connection.enable" or "acquisition.connection.availability" => Kind.Connection,
        "acquisition.module.update" or "acquisition.module.delete" or "acquisition.address.create"
            or "acquisition.module.disable" or "acquisition.module.enable" or "acquisition.module.availability" => Kind.Module,
        "acquisition.address.update" or "acquisition.address.delete" => Kind.Address,
        "schedule.edit" or "schedule.publish" or "schedule.update" or "schedule.enable" or "schedule.disable"
            or "schedule.delete" => Kind.Schedule,
        "control.interlock-settings" => Kind.Interlock,
        _ => null
    };

    internal static string Deleted(Guid id) => $"已刪除（{id.ToString()[..8]}）";

    /// <summary>回傳與輸入同順序的名稱；無法解析（沒有對象或不是可查名稱的對象）時為空值。</summary>
    public async Task<List<string?>> ResolveAsync(IReadOnlyList<(string Operation, string? Target)> items, CancellationToken token)
    {
        Dictionary<Kind, HashSet<Guid>> wanted = [];
        foreach ((string operation, string? target) in items)
        {
            if (KindOf(operation) is { } kind && Guid.TryParse(target, out Guid id))
            {
                if (!wanted.TryGetValue(kind, out HashSet<Guid>? ids))
                {
                    wanted[kind] = ids = [];
                }

                ids.Add(id);
            }
        }

        Dictionary<(Kind, Guid), string> found = [];
        foreach ((Kind kind, HashSet<Guid> ids) in wanted)
        {
            foreach ((Guid id, string name) in await LoadAsync(kind, [.. ids], token))
            {
                found[(kind, id)] = name;
            }
        }

        return [.. items.Select(item =>
        {
            if (KindOf(item.Operation) is { } kind && Guid.TryParse(item.Target, out Guid id))
            {
                return found.TryGetValue((kind, id), out string? name) ? name : Deleted(id);
            }

            return item.Target is not null && FixedNames.TryGetValue(item.Target, out string? fixedName) ? fixedName : null;
        })];
    }

    private async Task<List<(Guid Id, string Name)>> LoadAsync(Kind kind, Guid[] ids, CancellationToken token)
    {
        switch (kind)
        {
            case Kind.Equipment:
                {
                    var rows = await (
                        from item in database.Set<EquipmentItem>().AsNoTracking()
                        where ids.Contains(item.Id)
                        join page in database.Set<SitePage>().AsNoTracking() on item.PageId equals page.Id into pages
                        from page in pages.DefaultIfEmpty()
                        select new { item.Id, item.Name, item.SubsystemId, PageName = page == null ? null : page.Name }).ToListAsync(token);
                    return [.. rows.Select(row => (row.Id, EquipmentPath(row.SubsystemId, row.PageName, row.Name)))];
                }

            case Kind.Point:
                {
                    var rows = await (
                        from point in database.Set<Point>().AsNoTracking()
                        where ids.Contains(point.Id)
                        join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
                        join link in database.Set<EquipmentPoint>().AsNoTracking() on point.Id equals link.PointId into links
                        from link in links.DefaultIfEmpty()
                        join owner in database.Set<EquipmentItem>().AsNoTracking() on link.EquipmentId equals owner.Id into owners
                        from owner in owners.DefaultIfEmpty()
                        select new { point.Id, PointName = point.Name, DeviceName = device.Name, EquipmentName = owner == null ? null : owner.Name })
                        .ToListAsync(token);
                    return [.. rows.Select(row => (row.Id, (row.EquipmentName ?? row.DeviceName) + " / " + row.PointName))];
                }

            case Kind.Connection:
                {
                    var rows = await database.Set<ModbusConnection>().AsNoTracking().Where(item => ids.Contains(item.Id))
                        .Select(item => new { item.Id, item.Host, item.Port, item.SerialPort }).ToListAsync(token);
                    return [.. rows.Select(row => (row.Id, row.Host is not null ? $"{row.Host}:{row.Port}" : row.SerialPort ?? ""))];
                }

            case Kind.Module:
                {
                    var rows = await (
                        from device in database.Set<Device>().AsNoTracking()
                        where ids.Contains(device.Id)
                        join settings in database.Set<ModbusDevice>().AsNoTracking() on device.Id equals settings.DeviceId
                        select new { device.Id, device.Name, settings.UnitId }).ToListAsync(token);
                    return [.. rows.Select(row => (row.Id, $"{row.Name}（Unit {row.UnitId}）"))];
                }

            case Kind.Address:
                {
                    var rows = await (
                        from point in database.Set<Point>().AsNoTracking()
                        where ids.Contains(point.Id)
                        join address in database.Set<ModbusPoint>().AsNoTracking() on point.Id equals address.PointId
                        join device in database.Set<Device>().AsNoTracking() on point.DeviceId equals device.Id
                        select new { point.Id, device.Name, address.Area, address.Address }).ToListAsync(token);
                    return [.. rows.Select(row => (row.Id, row.Name + " " + ModbusConfigurationService.Format(row.Area, row.Address)))];
                }

            case Kind.Schedule:
                return [.. (await database.Set<ManagedSchedule>().AsNoTracking().Where(item => ids.Contains(item.Id))
                    .Select(item => item.Id).ToListAsync(token)).Select(id => (id, "排程 " + id.ToString()[..8]))];

            default:
                return [.. (await database.Set<EquipmentInterlockRule>().AsNoTracking().Where(item => ids.Contains(item.Id))
                    .Select(item => item.Id).ToListAsync(token)).Select(id => (id, "連動 " + id.ToString()[..8]))];
        }
    }

    private static string EquipmentPath(string subsystemId, string? pageName, string name) =>
        string.Join(" / ", new[] { SiteConfigurationService.SubsystemNameOf(subsystemId), pageName, name }.Where(part => part is not null));
}
