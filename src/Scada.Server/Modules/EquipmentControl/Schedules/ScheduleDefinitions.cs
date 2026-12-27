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
        Definition definition, CancellationToken token) =>
        (await ResolveAsync(database, configuration, [definition], token))[0];

    /// <summary>一次查出所有排程的控制對象，結果依排程的順序。</summary>
    internal static async Task<EquipmentSchedule[][]> ResolveAsync(ScadaDbContext database, IConfiguration configuration,
        IReadOnlyCollection<Definition> definitions, CancellationToken token)
    {
        Guid[] ids = [.. definitions.SelectMany(definition => definition.Targets).Select(item => item.PointId).Distinct()];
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
        return [.. definitions.Select(definition => definition.Targets.Select((target, index) =>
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
        }).ToArray())];
    }

    /// <summary>超出色溫範圍的第一個動作與可用範圍；沒有超出時為 null。</summary>
    internal static async Task<string?> ColorTempProblemAsync(ScadaDbContext database, Definition definition,
        CancellationToken token)
    {
        Guid?[] targets = [.. definition.Targets.Select(target =>
            target.Kind == ScheduleDefinitionRules.ControlKind ? target.PointId : (Guid?)null)];
        Dictionary<Guid, ColorTempRange> ranges =
            await ControlTargetReader.ColorTempRangesAsync(database, [.. targets.OfType<Guid>()], token);
        return (from entry in definition.Entries ?? []
                from action in entry.Actions
                where action.Value is not null && targets[action.Target] is Guid
                let problem = ranges.GetValueOrDefault(targets[action.Target]!.Value)?.Problem(action.Value!.Value)
                where problem is not null
                select $"{entry.Time} 的{problem}").FirstOrDefault();
    }

    /// <summary>
    /// 發布時與前一個已發布版本比對時間，寫成操作紀錄的變更摘要；只比對時間，不含對象與動作。
    /// 例如「08:00 → 07:30」；首次發布或時間沒有改變時為 null。
    /// </summary>
    public static string? DescribeTimeChange(ScheduleService.Definition? before, ScheduleService.Definition after)
    {
        if (before is null)
        {
            return null;
        }

        string[] previous = Times(before);
        string[] current = Times(after);
        string removed = string.Join('、', previous.Except(current));
        string added = string.Join('、', current.Except(previous));
        return (removed.Length > 0, added.Length > 0) switch
        {
            (true, true) => $"{removed} → {added}",
            (true, false) => $"移除 {removed}",
            (false, true) => $"新增 {added}",
            _ => null
        };
    }

    private static string[] Times(ScheduleService.Definition definition) => [.. (definition.Entries ?? [])
        .OrderBy(entry => entry.NextDay).ThenBy(entry => entry.Time, StringComparer.Ordinal)
        .Select(entry => (definition.Date is { } date ? $"{date:yyyy-MM-dd} " : "") + (entry.NextDay ? "隔日 " : "") + entry.Time)
        .Distinct()];
}
