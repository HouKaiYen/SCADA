

namespace Scada.Server.Modules.Audit;

/// <summary>查詢紀錄時把稽核對象的識別碼換成目前的名稱；名稱不隨紀錄儲存，改名後舊紀錄也顯示新名稱。每種對象只查一次資料庫。</summary>
internal sealed class AuditTargetNames(IEnumerable<IAuditTargetNameSource> sources)
{
    /// <summary>沒有識別碼的固定對象（稽核屬性預設的對象代碼）及其中文名稱。</summary>
    private static readonly Dictionary<string, string> FixedNames = new()
    {
        ["site-configuration"] = "案場配置",
        ["site-name"] = "案場名稱",
        ["site-public-view"] = "免登入查看",
        ["history-retention"] = "歷史保存期限",
        ["site-plan"] = "平面圖",
        ["alarm-reactions"] = "警報反應",
        ["alarm-groups"] = "警報群組",
        ["equipment"] = "設備",
        ["modbus-connection"] = "Modbus 連線",
        ["modbus-module"] = "Modbus 模組",
        ["modbus-address"] = "Modbus 位址",
        ["bacnet-device"] = "BACnet 設備",
        ["config-version"] = "專案存檔",
        ["bacnet-object"] = "BACnet 物件",
        ["device-imports"] = "設備匯入",
        ["graphic-page"] = "圖控頁面",
        ["graphic-pages"] = "全部圖控頁面",
        ["graphic-settings"] = "圖控設定",
        ["offline-license"] = "離線授權",
        ["server"] = "SCADA 伺服器",
        ["startup-setting"] = "開機自動啟動",
        ["startup-setting-on"] = "開機自動啟動（開啟）",
        ["startup-setting-off"] = "開機自動啟動（關閉）",
        ["point-batch"] = "點位批次",
        ["point-bindings"] = "點位綁定",
        ["local-accounts"] = "本機帳號",
        ["initial-administrator"] = "初始管理員",
        ["roles"] = "角色",
        ["initial-password-changed"] = "初始密碼已更換"
    };

    /// <summary>操作的識別碼指向哪一種對象；不屬於可查名稱的操作回傳空值。</summary>
    internal static AuditTargetKind? KindOf(string operation) => operation switch
    {
        "equipment.update" or "equipment.delete" or "equipment.points.publish" or "energy.meter-settings"
            or "camera.elevator-save" => AuditTargetKind.Equipment,
        "camera.save" or "camera.delete" => AuditTargetKind.Camera,
        "acquisition.bacnetDevice.update" or "acquisition.bacnetDevice.delete" or "acquisition.bacnetObject.create"
            or "acquisition.bacnetDevice.disable" or "acquisition.bacnetDevice.enable"
            or "acquisition.bacnetDevice.availability" => AuditTargetKind.BacnetDevice,
        "acquisition.bacnetObject.update" or "acquisition.bacnetObject.delete" => AuditTargetKind.BacnetObject,
        "energy.virtual-meter-settings" or "energy.virtual-meter-delete" => AuditTargetKind.VirtualMeter,
        "point.decode" or "point.rebind" or "control.execute" or "control.arming" or "control.release" => AuditTargetKind.Point,
        // 新增模組時路由上的識別碼是所屬連線，新增位址時是所屬模組
        "acquisition.connection.update" or "acquisition.connection.delete" or "acquisition.module.create"
            or "acquisition.connection.disable" or "acquisition.connection.enable" or "acquisition.connection.availability" => AuditTargetKind.Connection,
        "acquisition.module.update" or "acquisition.module.delete" or "acquisition.address.create"
            or "acquisition.module.disable" or "acquisition.module.enable" or "acquisition.module.availability" => AuditTargetKind.Module,
        "acquisition.address.update" or "acquisition.address.delete" => AuditTargetKind.Address,
        "schedule.edit" or "schedule.publish" or "schedule.update" or "schedule.enable" or "schedule.disable"
            or "schedule.delete" => AuditTargetKind.Schedule,
        "control.interlock-settings" or "control.interlock-publish" or "control.interlock-update" or "control.interlock-enable"
            or "control.interlock-disable" or "control.interlock-delete" => AuditTargetKind.Interlock,
        "control.button" or "control.virtual-button-settings" or "control.virtual-button-delete" => AuditTargetKind.VirtualButton,
        "control.group" or "control.group-settings" or "control.group-delete" => AuditTargetKind.ControlGroup,
        "config.version.create" or "config.version.delete" or "config.version.export" or "config.version.import"
            or "config.restore" => AuditTargetKind.ConfigVersion,
        "device-template.save" or "device-template.delete" => AuditTargetKind.DeviceTemplate,
        _ => null
    };

    /// <summary>已刪除對象的顯示文字；沒有保存當時名稱的舊紀錄以識別碼前 8 碼表示。</summary>
    internal static string Deleted(Guid id, string? savedName = null) =>
        savedName is null ? $"已刪除（{id.ToString()[..8]}）" : $"{savedName}（已刪除）";

    /// <summary>對象目前的名稱，寫入紀錄時保存；不是可查名稱的對象或對象不存在時為空值。</summary>
    public async Task<string?> CurrentAsync(string operation, string? target, CancellationToken token)
    {
        if (KindOf(operation) is not { } kind || !Guid.TryParse(target, out Guid id))
        {
            return null;
        }
        IReadOnlyDictionary<Guid, string> names = await SourceOf(kind).ResolveAsync(kind, [id], token);
        return names.TryGetValue(id, out string? name) ? name : null;
    }

    private IAuditTargetNameSource SourceOf(AuditTargetKind kind) => sources.Single(candidate => candidate.Kinds.Contains(kind));

    /// <summary>回傳與輸入同順序的名稱；無法解析（沒有對象或不是可查名稱的對象）時為空值。</summary>
    public async Task<List<string?>> ResolveAsync(
        IReadOnlyList<(string Operation, string? Target, string? SavedName)> items, CancellationToken token)
    {
        Dictionary<AuditTargetKind, HashSet<Guid>> wanted = [];
        foreach ((string operation, string? target, _) in items)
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

        Dictionary<(AuditTargetKind, Guid), string> found = [];
        foreach ((AuditTargetKind kind, HashSet<Guid> ids) in wanted)
        {
            foreach ((Guid id, string name) in await SourceOf(kind).ResolveAsync(kind, [.. ids], token))
            {
                found[(kind, id)] = name;
            }
        }

        return [.. items.Select(item =>
        {
            if (KindOf(item.Operation) is { } kind && Guid.TryParse(item.Target, out Guid id))
            {
                return found.TryGetValue((kind, id), out string? name) ? name : Deleted(id, item.SavedName);
            }

            // 沒有可查詢的對象時，顯示寫入當時保存的說明（例如匯出的內容、格式與筆數）。
            return item.Target is not null && FixedNames.TryGetValue(item.Target, out string? fixedName) ? fixedName : item.SavedName;
        })];
    }
}
