namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>發布時與前一個已發布版本比對時間，寫成操作紀錄的變更摘要；只比對時間，不含對象與動作。</summary>
internal static class ScheduleTimeChange
{
    /// <summary>例如「08:00 → 07:30」；首次發布或時間沒有改變時為 null。</summary>
    public static string? Describe(ScheduleService.Definition? before, ScheduleService.Definition after)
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
