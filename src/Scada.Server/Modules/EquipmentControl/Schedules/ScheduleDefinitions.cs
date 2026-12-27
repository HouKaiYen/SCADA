using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Hosting;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;
using static Scada.Server.Modules.EquipmentControl.Schedules.ScheduleService;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>保存的排程定義如何讀取、命名，以及依目前控制設定解析為各對象的時間表。</summary>
internal static class ScheduleDefinitions
{
    /// <summary>點位警報開關的排程動作：arm 開啟、disarm 關閉。</summary>
    internal const string ArmAction = "arm", DisarmAction = "disarm";
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>排程顯示名稱；舊格式沒有名稱時以識別碼前 8 碼代替。</summary>
    internal static string DisplayName(Guid id, Definition definition) => definition.Name ?? "排程 " + id.ToString()[..8];

    /// <summary>讀取保存的定義，舊格式轉為版本 2（動作名稱依目前控制設定轉為寫入值）。</summary>
    internal static Definition? Read(string? value, IConfiguration configuration) => value is null ? null
        : ScheduleDefinitionRules.Upgrade(JsonSerializer.Deserialize<Definition>(value, Json)!,
            SiteTimeZone.From(configuration),
            (point, action) => double.TryParse(configuration[$"EquipmentControl:Points:{point}:ManualActions:{action}"],
                NumberStyles.Float, CultureInfo.InvariantCulture, out double configured) && double.IsFinite(configured)
                    ? configured : null);

    /// <summary>
    /// 各控制對象的時間表，並依目前資料庫控制設定標示無效的對象與動作。可控制對象為可寫入的設備點位，
    /// 或 appsettings 設定可寫入的非計算（模擬）點位；警報開關為提供警報開關的點位。
    /// </summary>
    internal static async Task<EquipmentSchedule[]> ResolveAsync(ScadaDbContext database, IConfiguration configuration,
        Definition definition, CancellationToken token)
    {
        Guid[] ids = [.. definition.Targets.Select(item => item.PointId)];
        Dictionary<Guid, Func<bool, double, bool>> equipment =
            await ControlTargetReader.EquipmentActionsAsync(database, ids, token);
        HashSet<Guid> simulated = [.. (await database.Set<Point>()
            .Where(point => ids.Contains(point.Id) && point.Enabled && !point.IsCalculated)
            .Select(point => point.Id).ToListAsync(token))
            .Where(id => configuration.GetValue<bool>($"EquipmentControl:Points:{id}:Writable"))];
        HashSet<Guid> armable = [.. await (
            from setting in database.Set<EquipmentPoint>()
            join alarm in database.Set<PointAlarm>() on setting.PointId equals alarm.PointId
            where ids.Contains(setting.PointId) && alarm.Enabled && alarm.ArmingSwitch
            select setting.PointId).ToListAsync(token)];
        // 按鈕型只能按下（1），開關型可指定關或開（0、1）
        Dictionary<Guid, bool> switches = await database.Set<VirtualButton>().Where(button => ids.Contains(button.Id))
            .ToDictionaryAsync(button => button.Id, button => button.Kind == VirtualButtonKinds.Switch, token);
        HashSet<Guid> groups = [.. await database.Set<ControlGroup>().Where(group => ids.Contains(group.Id))
            .Select(group => group.Id).ToListAsync(token)];
        TimeZoneInfo zone = SiteTimeZone.From(configuration);
        return [.. definition.Targets.Select((target, index) =>
        {
            Func<string, double, bool>? accepts =
                target.Kind == VirtualTargets.ButtonKind
                    ? switches.TryGetValue(target.PointId, out bool toggle)
                        ? (_, value) => value == 1 || (toggle && value == 0) : null
                : target.Kind == VirtualTargets.GroupKind
                    ? groups.Contains(target.PointId) ? (_, value) => value == 1 : null
                : target.Kind == ScheduleDefinitionRules.ArmingKind
                    ? armable.Contains(target.PointId) ? (_, _) => true : null
                : equipment.TryGetValue(target.PointId, out Func<bool, double, bool>? control)
                    ? (op, value) => control(op == ScheduleDefinitionRules.PulseOp, value)
                : simulated.Contains(target.PointId) ? (op, _) => op == ScheduleDefinitionRules.SetOp : null;
            return EquipmentSchedule.For(definition, index, zone, accepts ?? ((_, _) => false))
                with { TargetValid = accepts is not null };
        })];
    }
}
