using System.Diagnostics.CodeAnalysis;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Audit;

internal sealed class AuditReader(ScadaDbContext database, AuditTargetNames targetNames, IEnumerable<IAuditEntrySource> entrySources)
{
    internal sealed record Entry(Guid Id, DateTimeOffset OccurredAt, string Actor, string Operation,
        string? Target, string Outcome, string? Source, string? Feedback, string? SourceIp, string? UserAgent)
    {
        /// <summary>
        /// 對象目前的名稱，查詢時才解析；對象已不存在時為「當時名稱（已刪除）」，沒有保存名稱的舊紀錄為
        /// 「已刪除（識別碼前 8 碼）」，無法解析時為空值。
        /// </summary>
        public string? TargetName { get; init; }
    }

    /// <summary>
    /// 分類：Session 為登入類（session.* 操作）；Config 為設定變更類（排除 session.* 與控制命令 control.execute）；
    /// System 為系統設定頁的最近操作（只含成功的項目）。
    /// </summary>
    internal enum Category { Session, Config, System }

    private static readonly string[] SystemOperations =
    [
        "server.restart", "startup-setting.update", "licensing.trial-renew", "licensing.import",
        "server.start", "server.stop", "server.abnormal-end",
    ];

    public static bool TryParseCategory(string text, out Category category)
    {
        switch (text)
        {
            case "session":
                category = Category.Session;
                return true;
            case "config":
                category = Category.Config;
                return true;
            case "system":
                category = Category.System;
                return true;
            default:
                category = default;
                return false;
        }
    }

    /// <summary>查詢條件；空值表示不限。時間區間為 [From, To)，Actor 與 Operation 為完全相符，Category 為分類。</summary>
    internal sealed record Filter(DateTimeOffset? From, DateTimeOffset? To, string? Actor, string? Operation, Category? Category = null);

    // 查詢投影由 EF Core 轉為 SQL 的 CAST，與執行環境的地區設定無關；加上 IFormatProvider 反而無法轉譯。
    [SuppressMessage("Globalization", "CA1305", Justification = "EF Core 轉為 SQL，不使用 .NET 的地區設定")]
    public async Task<List<Entry>> ListAsync(int limit, Filter filter, CancellationToken token)
    {
        var requests = database.Set<AuditEvent>().AsNoTracking()
            .Where(item => (filter.From == null || item.OccurredAt >= filter.From) && (filter.To == null || item.OccurredAt < filter.To)
                && (filter.Actor == null || item.Actor == filter.Actor)
                && (filter.Operation == null || item.Operation == filter.Operation)
                && (filter.Category == null
                    || (filter.Category == Category.Session && item.Operation.StartsWith("session."))
                    || (filter.Category == Category.Config && !item.Operation.StartsWith("session.")
                        && item.Operation != "control.execute")
                    || (filter.Category == Category.System && SystemOperations.Contains(item.Operation)
                        && item.StatusCode >= 200 && item.StatusCode < 300))).Select(item => new
                        {
                            item.Id,
                            item.OccurredAt,
                            item.Actor,
                            item.Operation,
                            item.Target,
                            Outcome = item.StatusCode.ToString(),
                            Source = (string?)null,
                            Feedback = (string?)null,
                            item.SourceIp,
                            item.UserAgent,
                            item.TargetName
                        });
        List<Entry> entries = await requests.OrderByDescending(item => item.OccurredAt).ThenByDescending(item => item.Id)
            .Take(limit).Select(item => new Entry(item.Id, item.OccurredAt, item.Actor, item.Operation, item.Target,
                item.Outcome, item.Source, item.Feedback, item.SourceIp, item.UserAgent)
            { TargetName = item.TargetName }).ToListAsync(token);
        foreach (IAuditEntrySource source in entrySources)
        {
            entries.AddRange(await source.ListAsync(limit, filter, token));
        }

        // 識別碼以文字比較，與資料庫 uuid 的排序一致。
        entries = [.. entries.OrderByDescending(entry => entry.OccurredAt)
            .ThenByDescending(entry => entry.Id.ToString("N"), StringComparer.Ordinal).Take(limit)];
        List<string?> names = await targetNames.ResolveAsync([.. entries.Select(entry => (entry.Operation, entry.Target, entry.TargetName))], token);
        return [.. entries.Select((entry, index) => entry with { TargetName = names[index] })];
    }
}
