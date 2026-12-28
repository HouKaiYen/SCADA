using Scada.Server.Modules.Licensing.LicenseFiles;

namespace Scada.Server.Modules.Licensing.Tracking;

/// <summary>
/// 授權隨身碟移除多久與曾到達的最晚時間。移除時間取時鐘與累計執行時間較大者，重新啟動或調整時鐘都不會重算。
/// </summary>
internal sealed record LicenseTrack(DateTimeOffset LastPresentAt, TimeSpan Missing, DateTimeOffset LatestAt)
{
    public static readonly TimeSpan Grace = TimeSpan.FromHours(72);

    public TimeSpan GraceLeft => Missing >= Grace ? TimeSpan.Zero : Grace - Missing;

    public static LicenseTrack Seen(DateTimeOffset now) => new(now, TimeSpan.Zero, now);

    /// <summary>更新到目前；elapsed 為上次更新後實際執行的時間（不受時鐘影響）。</summary>
    public LicenseTrack Advance(bool present, DateTimeOffset now, TimeSpan elapsed)
    {
        DateTimeOffset latest = now > LatestAt ? now : LatestAt;
        if (present)
        {
            return new(now, TimeSpan.Zero, latest);
        }

        TimeSpan counted = Missing + elapsed;
        TimeSpan byClock = now - LastPresentAt;
        return this with { Missing = byClock > counted ? byClock : counted, LatestAt = latest };
    }

    public bool IsExpired(LicenseGrant grant, TimeZoneInfo zone) => grant.ExpiresOn is { } last
        && DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(LatestAt, zone).DateTime) > last;
}

/// <summary>
/// 這次啟動已試用多久。只累計試用模式下的執行時間，有授權時不計；重新啟動才會重算。
/// Limit 為 null 表示不限制，只有偵錯版本會出現。
/// </summary>
internal sealed record TrialClock(TimeSpan? Limit, TimeSpan Used)
{
    public static readonly TimeSpan Standard = TimeSpan.FromHours(2);

    public bool Ended => Limit <= Used;

    public TimeSpan? Left => Limit is not { } limit ? null : limit > Used ? limit - Used : TimeSpan.Zero;

    /// <summary>再次啟用試用：重新計算時間。</summary>
    public TrialClock Renew() => this with { Used = TimeSpan.Zero };

    public TrialClock Advance(bool trial, TimeSpan elapsed) => trial ? this with { Used = Used + elapsed } : this;
}
