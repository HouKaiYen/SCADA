using System.Text.Json.Serialization;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

// 型別巢狀於服務內，是因為 API 文件的結構名稱由外層型別名稱組成
internal sealed partial class ScheduleService
{
    /// <summary>控制對象。版本 2 以 <see cref="Kind"/>（control、arming）區分；舊格式以 <see cref="Action"/> 指定動作名稱。</summary>
    internal sealed record Target(Guid PointId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Action = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Kind = null);

    /// <summary>時間列中一個對象的動作：Target 為 Targets 的索引，Value 只用於 set。</summary>
    internal sealed record EntryAction(int Target, string Op,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Value = null);

    /// <summary>時間列：案場時間 HH:mm；NextDay 表示在所屬那天的下一天執行。</summary>
    internal sealed record Entry(string Time, EntryAction[] Actions, bool NextDay = false);

    /// <summary>
    /// 排程定義。版本 2 為每週（<see cref="Days"/>）或單次（<see cref="Date"/>）的時間列；
    /// 舊格式只有首次時間、每週重複與各對象的動作名稱，沒有 <see cref="Entries"/>。
    /// </summary>
    internal sealed record Definition(Target[] Targets, DateOnly[]? Holidays = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Name = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Mode = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DayOfWeek[]? Days = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateOnly? Date = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Entry[]? Entries = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? FirstAt = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Weekly = null);

    internal sealed record Edit(int Revision, Definition? Definition);
}
