namespace Scada.Server.Modules.Licensing.Tracking;

/// <summary>
/// 這次啟動已試用多久。只累計試用模式下的執行時間，有授權時不計；重新啟動才會重算。
/// Limit 為 null 表示不限制，只有偵錯版本會出現。
/// </summary>
internal sealed record TrialClock(TimeSpan? Limit, TimeSpan Used)
{
    public static readonly TimeSpan Standard = TimeSpan.FromHours(2);

    public bool Ended => Limit <= Used;

    public TimeSpan? Left => Limit is not { } limit ? null : limit > Used ? limit - Used : TimeSpan.Zero;

    public TrialClock Advance(bool trial, TimeSpan elapsed) => trial ? this with { Used = Used + elapsed } : this;
}
