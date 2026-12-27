namespace Scada.Server.Modules.Alarms.Detection;

/// <summary>
/// 判斷點位的警報來源是否已可判斷：點位的來源建立或重建（點位設定變更）後，要等一輪在「首次看到變更之後」才開始的採集完成，
/// 最新讀值才確定是依新設定算出；在那之前沿用警報目前狀態，不發生也不恢復。
/// 以首次看到的時間而非資料庫時間比較，避免交易尚未提交時開始的那一輪仍讀到舊設定。
/// 以點位為單位：同一點位的多個來源（例如多狀態代碼）取最新的變更時間。
/// </summary>
internal sealed class AlarmSourceSettling
{
    private Dictionary<Guid, (DateTime ChangedAt, DateTime FirstSeen)> seen = [];

    /// <summary>記錄這次讀到的全部來源；不在其中的點位一併忘記。</summary>
    public void Observe(IEnumerable<AlarmSource> sources, DateTime now)
    {
        Dictionary<Guid, (DateTime, DateTime)> next = [];
        foreach (IGrouping<Guid, AlarmSource> point in sources.GroupBy(source => source.PointId))
        {
            DateTime changedAt = point.Max(source => source.ChangedAt);
            next[point.Key] = seen.TryGetValue(point.Key, out (DateTime ChangedAt, DateTime FirstSeen) entry)
                && entry.ChangedAt == changedAt ? entry : (changedAt, now);
        }
        seen = next;
    }

    public bool IsSettled(Guid pointId, DateTime? lastRoundStartedAt) =>
        seen.TryGetValue(pointId, out (DateTime ChangedAt, DateTime FirstSeen) entry) && lastRoundStartedAt > entry.FirstSeen;
}

/// <summary>警報判斷需要知道的採集進度（由採集模組實作）。</summary>
internal interface ISamplingProgress
{
    /// <summary>最近一次更新的讀值；尚未開始或停止採集時為 null。</summary>
    SamplingRound? LastRound { get; }

    /// <summary>此刻以前的讀值都已存入資料庫；停止採集後仍保留，供判斷記錄到何時為止。</summary>
    DateTime? LastSaved { get; }

    /// <summary>讀值下次更新或停止採集時結束；先取得再判斷，判斷期間的更新才不會錯過。</summary>
    Task NextRound { get; }
}

/// <summary>一次讀值更新：依哪個時間點的設定讀取與換算，以及尚無該設定讀值的點位。</summary>
internal sealed record SamplingRound(DateTime StartedAt, IReadOnlySet<Guid> Waiting)
{
    /// <summary>該點位的讀值依哪個時間點的設定算出；還沒讀到時為 null。</summary>
    public DateTime? StartedAtFor(Guid pointId) => Waiting.Contains(pointId) ? null : StartedAt;
}
