using System.Globalization;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>一個對象的時間列：案場時間、是否隔天與寫入值（警報開關 1 開啟、0 關閉）；Valid 為對象是否接受此動作。</summary>
internal sealed record ScheduleSlot(TimeOnly Time, bool NextDay, double Value, bool Valid = true);

/// <summary>一個排程時間點；假日例外（Holiday）或對象無效（Valid 為 false）時不送命令。</summary>
internal sealed record ScheduledOccurrence(DateTimeOffset At, double Value, bool Holiday, bool Valid);

/// <summary>
/// 一個控制對象的排程時間表：單次日期（<see cref="Date"/>）或每週星期（<see cref="Days"/>）的時間列。
/// 星期、單次日期與假日例外都依時間列「所屬的那天」判斷；StartAt 之前的時間點不存在。
/// </summary>
internal sealed record EquipmentSchedule(Guid PointId, ScheduleSlot[] Slots, DayOfWeek[] Days, DateOnly? Date,
    DateOnly[] Holidays, TimeZoneInfo Zone, DateTimeOffset StartAt, EquipmentControlKind Kind = EquipmentControlKind.Control)
{
    private static readonly DateOnly FirstDay = new(2000, 1, 1), LastDay = new(9900, 12, 31);

    /// <summary>控制對象本身是否有效（可控制的點位或提供警報開關的點位）。</summary>
    public bool TargetValid { get; init; } = true;

    /// <summary>對象與各時間列的動作皆有效。</summary>
    public bool IsValid => TargetValid && Slots.All(slot => slot.Valid);

    /// <summary>版本 2 定義中第 target 個對象的時間表；accepts 依動作（op、寫入值）判斷是否有效，省略時皆有效。</summary>
    public static EquipmentSchedule For(ScheduleService.Definition definition, int target, TimeZoneInfo zone,
        Func<string, double, bool>? accepts = null) => new(
        definition.Targets[target].PointId,
        [.. definition.Entries!.SelectMany(entry => entry.Actions.Where(action => action.Target == target)
            .Select(action => Slot(entry, action, accepts)))],
        definition.Days ?? [], definition.Date, definition.Holidays ?? [], zone,
        definition.FirstAt ?? DateTimeOffset.MinValue,
        definition.Targets[target].Kind == ScheduleDefinitionRules.ArmingKind
            ? EquipmentControlKind.Arming : EquipmentControlKind.Control);

    private static ScheduleSlot Slot(ScheduleService.Entry entry, ScheduleService.EntryAction action,
        Func<string, double, bool>? accepts)
    {
        double value = action.Op switch
        {
            ScheduleService.ArmAction or ScheduleDefinitionRules.PulseOp => 1,
            ScheduleService.DisarmAction => 0,
            _ => action.Value ?? double.NaN,
        };
        return new(TimeOnly.Parse(entry.Time, CultureInfo.InvariantCulture), entry.NextDay, value,
            double.IsFinite(value) && (accepts?.Invoke(action.Op, value) ?? true));
    }

    /// <summary>首次時間加上每週重複的排程（appsettings 設定）；時間依首次時間的時差。</summary>
    public static EquipmentSchedule FromFirstAt(Guid pointId, double value, DateTimeOffset firstAt, bool weekly,
        DateOnly[] holidays)
    {
        TimeZoneInfo zone = TimeZoneInfo.CreateCustomTimeZone("fixed", firstAt.Offset, null, null);
        DateOnly date = DateOnly.FromDateTime(firstAt.DateTime);
        return new(pointId, [new(TimeOnly.FromDateTime(firstAt.DateTime), false, value)],
            weekly ? [firstAt.DayOfWeek] : [], weekly ? null : date, holidays, zone, firstAt);
    }

    /// <summary>from（含）之後的時間點，依時間遞增；同一時刻只有一個。</summary>
    public IEnumerable<ScheduledOccurrence> From(DateTimeOffset from)
    {
        if (Slots.Length == 0 || (Date is null && Days.Length == 0))
        {
            yield break;
        }

        // 資料庫時間精度為微秒
        DateTimeOffset start = Truncate(StartAt);
        if (from < start)
        {
            from = start;
        }

        DateOnly first = from.Year < FirstDay.Year
            ? FirstDay : DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(from, Zone).DateTime).AddDays(-1);
        DateOnly last = LastDay;
        if (Date is DateOnly once)
        {
            first = first > once ? first : once;
            last = once.AddDays(1);
        }

        for (DateOnly day = first; day <= last; day = day.AddDays(1))
        {
            // 這一天會發生的時間點：當天列屬於今天，隔天列屬於前一天。同一時刻取非假日者，其次取當天列。
            IEnumerable<ScheduledOccurrence> occurrences = Slots
                .Select(slot => (slot, owner: slot.NextDay ? day.AddDays(-1) : day))
                .Where(item => Date is DateOnly date ? item.owner == date : Days.Contains(item.owner.DayOfWeek))
                .Select(item => (item.slot, holiday: Holidays.Contains(item.owner)))
                .GroupBy(item => item.slot.Time)
                .OrderBy(group => group.Key)
                .Select(group => group.OrderBy(item => item.holiday).ThenBy(item => item.slot.NextDay).First())
                .Select(item => new ScheduledOccurrence(Instant(day, item.slot.Time), item.slot.Value, item.holiday,
                    item.slot.Valid));
            foreach (ScheduledOccurrence occurrence in occurrences.Where(item => item.At >= from))
            {
                yield return occurrence;
            }
        }
    }

    /// <summary>上次執行（previous）之後、且不早於啟用時間（notBefore）的下一個時間點。</summary>
    public ScheduledOccurrence? GetNext(DateTimeOffset? previous, DateTimeOffset? notBefore)
    {
        DateTimeOffset from = notBefore ?? DateTimeOffset.MinValue;
        if (previous is DateTimeOffset ran && ran.AddMicroseconds(1) > from)
        {
            from = ran.AddMicroseconds(1);
        }

        return From(from).FirstOrDefault();
    }

    /// <summary>from（含）之後第一個會送出命令的時間點（非假日例外且對象有效）；沒有時為 null。</summary>
    public ScheduledOccurrence? GetUpcoming(DateTimeOffset from) =>
        Slots.Any(slot => slot.Valid) ? From(from).FirstOrDefault(item => !item.Holiday && item.Valid) : null;

    public static bool IsMissed(DateTimeOffset occurrence, DateTimeOffset startedAt) => occurrence < startedAt;

    private DateTimeOffset Instant(DateOnly day, TimeOnly time)
    {
        DateTime local = day.ToDateTime(time);
        return Truncate(new DateTimeOffset(local, Zone.GetUtcOffset(local)));
    }

    private static DateTimeOffset Truncate(DateTimeOffset value) =>
        value.AddTicks(-(value.Ticks % TimeSpan.TicksPerMicrosecond));
}
