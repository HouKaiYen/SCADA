using Scada.Server.Modules.Licensing.LicenseFiles;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Licensing.Tracking;

/// <summary>保存目前採用的授權檔與隨身碟移除時間，拔除隨身碟後仍可繼續判斷。</summary>
internal sealed class PostgresLicenseStore(ScadaDbContext database)
{
    public async Task<(LicenseDocument Document, LicenseTrack Track)?> ReadAsync(CancellationToken token)
    {
        StoredLicense? stored = await database.Set<StoredLicense>().AsNoTracking().SingleOrDefaultAsync(token);
        return stored is null ? null : (new(stored.Payload, stored.Signature),
            new(stored.LastPresentAt, TimeSpan.FromSeconds(stored.MissingSeconds), stored.LatestAt));
    }

    public Task SaveAsync(LicenseDocument document, LicenseTrack track, CancellationToken token)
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
}
