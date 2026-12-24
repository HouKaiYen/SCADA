using System.Globalization;
using static Scada.Server.Modules.EquipmentControl.Schedules.ScheduleService;

using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>排程定義版本 2 的驗證、舊格式轉換與案場時區。</summary>
internal static class ScheduleDefinitionRules
{
    internal const string WeeklyMode = "weekly", OnceMode = "once";
    internal const string ControlKind = "control", ArmingKind = "arming";
    internal const string SetOp = "set", PulseOp = "pulse";

    internal static string KindOf(EquipmentControlKind kind) => kind switch
    {
        EquipmentControlKind.Arming => ArmingKind,
        EquipmentControlKind.Button => VirtualTargets.ButtonKind,
        EquipmentControlKind.Group => VirtualTargets.GroupKind,
        _ => ControlKind
    };

    internal static EquipmentControlKind KindFrom(string? kind) => kind switch
    {
        ArmingKind => EquipmentControlKind.Arming,
        VirtualTargets.ButtonKind => EquipmentControlKind.Button,
        VirtualTargets.GroupKind => EquipmentControlKind.Group,
        _ => EquipmentControlKind.Control
    };

    /// <summary>時間列格式；轉換自舊格式的時間可能帶秒。</summary>
    internal const string TimeFormat = "HH:mm";
    internal const string UpgradedTimeFormat = "HH:mm:ss.FFFFFFF";

    private const int MaxTargets = 64, MaxEntries = 64, MaxHolidays = 366, MaxNameLength = 64;

    /// <summary>案場時區（設定 Site:TimeZone，預設 Asia/Taipei）。</summary>
    internal static TimeZoneInfo SiteTimeZone(IConfiguration configuration)
    {
        string id = configuration["Site:TimeZone"] is { Length: > 0 } configured ? configured : "Asia/Taipei";
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            throw new InvalidOperationException($"Site:TimeZone '{id}' is not a known time zone.", error);
        }
    }

    /// <summary>
    /// 舊格式轉為每週（首次時間的星期）或單次的版本 2；已是版本 2 者原樣回傳。
    /// 保留首次時間作為起點，讓尚未開始的排程不因升級提早執行。
    /// </summary>
    /// <param name="legacyValue">舊格式動作名稱依目前控制設定的寫入值；找不到時為 null。</param>
    internal static Definition Upgrade(Definition definition, TimeZoneInfo zone, Func<Guid, string, double?> legacyValue)
    {
        if (definition.Entries is not null)
        {
            return definition;
        }

        DateTimeOffset first = definition.FirstAt!.Value;
        DateTimeOffset local = TimeZoneInfo.ConvertTime(first, zone);
        DateOnly date = DateOnly.FromDateTime(local.DateTime);
        // 舊格式的假日依首次時間的時差判斷，換到案場時區時日期要跟著平移
        int shift = date.DayNumber - DateOnly.FromDateTime(first.DateTime).DayNumber;
        bool weekly = definition.Weekly ?? false;
        TimeOnly time = TimeOnly.FromDateTime(local.DateTime);
        string format = time.Ticks % TimeSpan.TicksPerMinute == 0 ? TimeFormat : UpgradedTimeFormat;
        EntryAction[] actions = [.. definition.Targets.Select((target, index) => target.Action is ArmAction or DisarmAction
            ? new EntryAction(index, target.Action)
            : new EntryAction(index, SetOp, legacyValue(target.PointId, target.Action!)))];

        return new Definition(
            [.. definition.Targets.Select(target =>
                new Target(target.PointId, Kind: target.Action is ArmAction or DisarmAction ? ArmingKind : ControlKind))],
            [.. (definition.Holidays ?? []).Select(holiday => holiday.AddDays(shift))],
            Mode: weekly ? WeeklyMode : OnceMode,
            Days: weekly ? [local.DayOfWeek] : null,
            Date: weekly ? null : date,
            Entries: [new Entry(time.ToString(format, CultureInfo.InvariantCulture), actions)],
            FirstAt: first);
    }

    /// <summary>版本 2 輸入的檢查；通過時為 null，否則為第一個問題。</summary>
    internal static string? Validate(Definition definition)
    {
        if (definition.FirstAt is not null || definition.Weekly is not null
            || definition.Targets?.Any(target => target?.Action is not null) == true)
        {
            return "不可混用舊格式欄位";
        }

        if (string.IsNullOrWhiteSpace(definition.Name) || definition.Name.Length > MaxNameLength)
        {
            return $"名稱必填且不超過 {MaxNameLength} 字";
        }

        return ValidateDays(definition) ?? ValidateTargets(definition.Targets) ?? ValidateEntries(definition);
    }

    private static string? ValidateDays(Definition definition)
    {
        if (definition.Mode == WeeklyMode)
        {
            if (definition.Days is not { Length: > 0 } days || days.Any(day => !Enum.IsDefined(day))
                || days.Distinct().Count() != days.Length || definition.Date is not null)
            {
                return "每週排程須勾選不重複的星期且不指定日期";
            }
        }
        else if (definition.Mode == OnceMode)
        {
            if (definition.Date is not DateOnly date || !InRange(date) || definition.Days is { Length: > 0 })
            {
                return "單次排程須指定日期且不勾選星期";
            }
        }
        else
        {
            return "模式須為 weekly 或 once";
        }

        return definition.Holidays is { Length: <= MaxHolidays } holidays && holidays.All(InRange)
            ? null : "假日例外日期不正確";
    }

    private static bool InRange(DateOnly date) => date.Year is >= 2000 and <= 9900;

    private static string? ValidateTargets(Target[]? targets) =>
        targets is { Length: > 0 and <= MaxTargets }
        && targets.All(target => target is { Kind: ControlKind or ArmingKind or VirtualTargets.ButtonKind or VirtualTargets.GroupKind }
            && target.PointId != Guid.Empty)
        && targets.Select(target => (target.Kind, target.PointId)).Distinct().Count() == targets.Length
            ? null : "控制對象不正確或重複";

    private static string? ValidateEntries(Definition definition)
    {
        if (definition.Entries is not { Length: > 0 and <= MaxEntries } entries || entries.Any(entry => entry is null))
        {
            return "至少要有一個時間列";
        }

        HashSet<(string, bool)> seen = [];
        foreach (Entry entry in entries)
        {
            if (!TimeOnly.TryParseExact(entry.Time, TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            {
                return $"時間格式須為 {TimeFormat}：{entry.Time}";
            }

            string label = (entry.NextDay ? "隔天 " : "") + entry.Time;
            if (!seen.Add((entry.Time, entry.NextDay)))
            {
                return $"時間列重複：{label}";
            }

            if (entry.Actions is not { Length: > 0 })
            {
                return $"{label} 沒有任何動作";
            }

            if (entry.Actions.Any(action => action is null || action.Target < 0 || action.Target >= definition.Targets.Length)
                || entry.Actions.Select(action => action.Target).Distinct().Count() != entry.Actions.Length)
            {
                return $"{label} 的動作對象不存在或重複";
            }

            foreach (EntryAction action in entry.Actions)
            {
                string? expected = definition.Targets[action.Target].Kind == ArmingKind
                    ? action.Op is ArmAction or DisarmAction ? null : "警報開關"
                    // 按鍵與群組只接受寫入值：按下或套用為 1，開關型按鍵 0 關、1 開
                    : definition.Targets[action.Target].Kind is VirtualTargets.ButtonKind or VirtualTargets.GroupKind
                        ? action.Op == SetOp ? null : "虛擬按鍵或群組"
                        : action.Op is SetOp or PulseOp ? null : "控制點位";
                if (expected is not null)
                {
                    return $"{label} 的動作與對象種類不符（{expected}）";
                }

                if (action.Op == SetOp ? action.Value is not double value || !double.IsFinite(value) : action.Value is not null)
                {
                    return $"{label} 的寫入值不正確";
                }
            }
        }

        return null;
    }
}
