namespace Scada.Server.Database.Changes;

/// <summary>與前一次檢查相比，哪些資料需要重讀；All 表示第一次或定期的完整檢查。</summary>
internal sealed record DataChanges(bool Settings, bool Alarms, bool All);

/// <summary>
/// 供背景工作判斷是否要重讀設定與警報：有新提交的變更時重讀，另外每 <see cref="FullCheck"/> 完整重讀一次，補上任何遺漏。
/// 檢查後讀取失敗時要呼叫 <see cref="Reset"/>，下次才會再讀。
/// </summary>
internal sealed class DataWatch(TimeProvider clock)
{
    public static readonly TimeSpan FullCheck = TimeSpan.FromSeconds(30);

    private DataRevision? seen;
    private DateTimeOffset checkedAt;

    /// <summary>必須在重讀資料之前呼叫：重讀期間又有變更時，下次檢查仍會發現。</summary>
    public async Task<DataChanges> CheckAsync(ScadaDbContext database, CancellationToken token)
    {
        DateTimeOffset now = clock.GetUtcNow();
        DataRevision current = await DataRevision.ReadAsync(database, token);
        bool all = seen is null || now - checkedAt >= FullCheck;
        DataChanges changes = new(all || current.Settings != seen!.Settings, all || current.Alarms != seen!.Alarms, all);
        seen = current;
        if (all)
        {
            checkedAt = now;
        }

        return changes;
    }

    public void Reset() => seen = null;
}
