using Scada.Server.Modules.Licensing.Tracking;
using Scada.Server.Hosting;
using Scada.Server.Modules.Licensing.LicenseFiles;
using Scada.Server.Modules.Licensing.UsbDrives;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Licensing;

/// <summary>
/// 定期讀取插著的隨身碟與授權檔，維持目前的授權狀態。
/// 保存目前採用的授權檔與隨身碟移除時間，拔除隨身碟後仍可繼續判斷。
/// </summary>
internal sealed partial class LicenseWorker(IServiceScopeFactory scopes, IUsbDrives drives, LicenseVerifier verifier,
    IConfiguration configuration, TimeProvider clock, ILogger<LicenseWorker> logger) : BackgroundService, IRunPermit
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly SemaphoreSlim turn = new(1, 1);
    private readonly TimeZoneInfo zone = SiteTimeZone.From(configuration);
    private long? lastRefresh;

    private sealed record Candidate(LicenseDocument Document, LicenseGrant Grant);

    public LicenseState Current { get; private set; } = LicenseState.None;

    /// <summary>目前這一輪的試用時間。</summary>
    public TrialClock Trial { get; private set; } = new(TrialLimit(configuration), TimeSpan.Zero);

    public bool Allowed => !Current.IsTrial || !Trial.Ended;

    public bool IsConfigured => verifier.IsConfigured;

    public LicenseSummary Summary()
    {
        LicenseState state = Current;
        return new(state.IsTrial, state.IsTrial ? (int?)Trial.Left?.TotalSeconds : null, state.UsedPoints,
            state.Grant?.PointLimit);
    }

    public override void Dispose()
    {
        turn.Dispose();
        base.Dispose();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using PeriodicTimer timer = new(Interval, clock);
        do
        {
            try
            {
                await RefreshAsync(stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                LogRefreshFailed(logger, error);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public async Task<LicenseState> RefreshAsync(CancellationToken token)
    {
        await turn.WaitAsync(token);
        try
        {
            return await RefreshCoreAsync(null, token);
        }
        finally
        {
            turn.Release();
        }
    }

    /// <summary>
    /// 試用結束後再次啟用；試用仍在進行或授權足夠時回傳 false。在更新授權的同一個鎖內判斷，同時啟用只有一次生效。
    /// </summary>
    public async Task<bool> RenewTrialAsync(CancellationToken token)
    {
        await turn.WaitAsync(token);
        try
        {
            await RefreshCoreAsync(null, token);
            if (Allowed)
            {
                return false;
            }

            Trial = Trial.Renew();
            return true;
        }
        finally
        {
            turn.Release();
        }
    }

    /// <summary>匯入授權檔；簽章、內容或隨身碟不符，或比目前的授權舊時拒絕，並保留原授權。</summary>
    public async Task<OperationResult> ImportAsync(LicenseDocument document, CancellationToken token)
    {
        if (verifier.Verify(document) is not { } grant)
        {
            return Refused("授權檔的簽章或內容不正確，請向供應商確認。");
        }

        await turn.WaitAsync(token);
        try
        {
            if (!drives.Connected().Any(drive => drive.Id == grant.DriveId))
            {
                return Refused("授權檔不屬於目前插著的隨身碟，請插上授權用的隨身碟再匯入。");
            }

            await RefreshCoreAsync(new Candidate(document, grant), token);
            return Current.Grant == grant ? OperationResult.Completed(Current) : Refused("目前的授權比這個授權檔新，沒有變更。");
        }
        finally
        {
            turn.Release();
        }
    }

    private async Task<LicenseState> RefreshCoreAsync(Candidate? imported, CancellationToken token)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        ScadaDbContext database = scope.ServiceProvider.GetRequiredService<ScadaDbContext>();
        IReadOnlyList<UsbDrive> connected = drives.Connected();
        DateTimeOffset now = clock.GetUtcNow();
        TimeSpan elapsed = lastRefresh is { } last ? clock.GetElapsedTime(last) : TimeSpan.Zero;

        Trial = Trial.Advance(Current.IsTrial, elapsed);
        lastRefresh = clock.GetTimestamp();

        (LicenseDocument Document, LicenseTrack Track)? stored = await ReadStoredAsync(database, token);
        Candidate? current = stored is { } item && verifier.Verify(item.Document) is { } grant
            ? new(item.Document, grant) : null;
        List<Candidate> found = [.. drives.LicenseFiles().Select(Read).OfType<Candidate>()];
        if (imported is not null)
        {
            found.Add(imported);
        }

        bool IsPresent(Candidate candidate) => connected.Any(drive => drive.Id == candidate.Grant.DriveId);
        Candidate? newest = found.Where(IsPresent).MaxBy(candidate => candidate.Grant.IssuedAt);
        LicenseTrack? track = null;
        if (newest is not null && (current is null || newest.Grant.IssuedAt > current.Grant.IssuedAt || !IsPresent(current)))
        {
            // 重新簽發的授權以簽發時間重新起算最晚日期，電腦時間曾經誤調到未來時才能恢復
            bool reissued = current is null || newest.Grant.IssuedAt > current.Grant.IssuedAt;
            DateTimeOffset latest = reissued ? newest.Grant.IssuedAt : stored!.Value.Track.LatestAt;
            current = newest;
            track = new LicenseTrack(now, TimeSpan.Zero, latest).Advance(true, now, TimeSpan.Zero);
        }
        else if (current is not null)
        {
            track = stored!.Value.Track.Advance(IsPresent(current), now, elapsed);
        }

        if (current is not null)
        {
            await SaveStoredAsync(database, current.Document, track!, token);
        }

        int used = await scope.ServiceProvider.GetRequiredService<PointQuota>().UsedAsync(token);
        bool present = current is not null && IsPresent(current);
        bool active = current is not null && track!.GraceLeft > TimeSpan.Zero;
        return Current = new(active ? current!.Grant : null, present, active ? track!.GraceLeft : TimeSpan.Zero,
            active && track!.IsExpired(current!.Grant, zone), !present && found.Count > 0, connected, used);
    }

    private static async Task<(LicenseDocument Document, LicenseTrack Track)?> ReadStoredAsync(ScadaDbContext database,
        CancellationToken token)
    {
        StoredLicense? stored = await database.Set<StoredLicense>().AsNoTracking().SingleOrDefaultAsync(token);
        return stored is null ? null : (new(stored.Payload, stored.Signature),
            new(stored.LastPresentAt, TimeSpan.FromSeconds(stored.MissingSeconds), stored.LatestAt));
    }

    private static Task<int> SaveStoredAsync(ScadaDbContext database, LicenseDocument document, LicenseTrack track,
        CancellationToken token)
    {
        DateTimeOffset seen = track.LastPresentAt.ToUniversalTime();
        DateTimeOffset latest = track.LatestAt.ToUniversalTime();
        // 秒數只增不減地取整，避免每次更新都少算
        int missing = (int)Math.Min(Math.Ceiling(track.Missing.TotalSeconds), int.MaxValue);
        return database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO scada_offline_license (payload, signature, last_present_at, missing_seconds, latest_at)
            VALUES ({document.Payload}, {document.Signature}, {seen}, {missing}, {latest})
            ON CONFLICT (singleton) DO UPDATE SET payload = excluded.payload, signature = excluded.signature,
                last_present_at = excluded.last_present_at, missing_seconds = excluded.missing_seconds,
                latest_at = excluded.latest_at
            """, token);
    }

    private static TimeSpan? TrialLimit(IConfiguration configuration)
    {
#if DEBUG
        return configuration.GetValue<double?>("Licensing:TrialMinutes") is { } minutes ? TimeSpan.FromMinutes(minutes) : null;
#else
        _ = configuration;
        return TrialClock.Standard;
#endif
    }

    private Candidate? Read(string text)
    {
        try
        {
            return JsonSerializer.Deserialize<LicenseDocument>(text, Json) is { } document
                && verifier.Verify(document) is { } grant ? new(document, grant) : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static OperationResult Refused(string message)
    {
        ValidationFailure failure = new();
        failure.Add("", message);
        return OperationResult.Rejected(failure);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "無法更新授權狀態，沿用上一次的結果")]
    private static partial void LogRefreshFailed(ILogger logger, Exception error);
}
