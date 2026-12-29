using Microsoft.EntityFrameworkCore;

namespace Scada.Server.Database.Changes;

/// <summary>
/// 設定與警報事件目前的版本；與先前讀到的不同就代表有新提交的變更。先讀版本再讀資料，讀取期間又有變更時下次比較仍會不同。
/// 較早開始的交易可能較晚提交，因此以筆數、總和與最大值一起比較，不能只看最大的交易編號。
/// </summary>
internal sealed record DataRevision(string Settings, string Alarms)
{
    private sealed record Row(string Kind, string Mark);

    public static async Task<DataRevision> ReadAsync(ScadaDbContext database, CancellationToken token)
    {
        Dictionary<string, string> marks = await database.Database.SqlQueryRaw<Row>("""
            SELECT kind AS "Kind", concat_ws(':', count(*), sum(transaction_id::text::numeric), max(transaction_id::text::numeric)) AS "Mark"
            FROM scada_settings_changes GROUP BY kind
            """).ToDictionaryAsync(row => row.Kind, row => row.Mark, token);
        return new(marks.GetValueOrDefault(DataChange.Settings, ""), marks.GetValueOrDefault(DataChange.Alarms, ""));
    }

    /// <summary>清除早已讀過的記號，讓表維持很小。</summary>
    public static Task TrimAsync(ScadaDbContext database, CancellationToken token) =>
        database.Set<DataChange>().Where(change => change.ChangedAt < DateTime.UtcNow.AddMinutes(-10)).ExecuteDeleteAsync(token);
}
