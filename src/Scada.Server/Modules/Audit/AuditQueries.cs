using System.Diagnostics.CodeAnalysis;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl;

namespace Scada.Server.Modules.Audit;

internal sealed class AuditQueries(ScadaDbContext database)
{
    internal sealed record Entry(Guid Id, DateTimeOffset OccurredAt, string Actor, string Operation,
        string? Target, string Outcome, string? Source, string? Feedback);

    // 查詢投影由 EF Core 轉為 SQL 的 CAST，與執行環境的地區設定無關；加上 IFormatProvider 反而無法轉譯。
    [SuppressMessage("Globalization", "CA1305", Justification = "EF Core 轉為 SQL，不使用 .NET 的地區設定")]
    public Task<List<Entry>> ListAsync(int limit, CancellationToken token)
    {
        var requests = database.Set<AuditEvent>().AsNoTracking().Select(item => new
        {
            item.Id,
            item.OccurredAt,
            item.Actor,
            item.Operation,
            item.Target,
            Outcome = item.StatusCode.ToString(),
            Source = (string?)null,
            Feedback = (string?)null
        });
        var commands = database.Set<EquipmentControlAudit>().AsNoTracking().Select(item => new
        {
            item.Id,
            OccurredAt = item.AcceptedAt,
            item.Actor,
            Operation = "control.execute",
            Target = (string?)item.PointId.ToString(),
            item.Outcome,
            Source = (string?)item.Source,
            item.Feedback
        });
        return requests.Concat(commands).OrderByDescending(item => item.OccurredAt).ThenByDescending(item => item.Id)
            .Take(limit).Select(item => new Entry(item.Id, item.OccurredAt, item.Actor, item.Operation, item.Target,
                item.Outcome, item.Source, item.Feedback)).ToListAsync(token);
    }
}
