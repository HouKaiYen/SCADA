using Scada.Server.Modules.Alarms;

namespace Scada.Server.Modules.Points;

/// <summary>採集進度（由取樣模組實作）。</summary>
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
