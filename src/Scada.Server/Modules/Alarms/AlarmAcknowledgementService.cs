using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Realtime;

namespace Scada.Server.Modules.Alarms;

/// <summary>確認警報：單一事件與範圍內全部確認。</summary>
internal sealed class AlarmAcknowledgementService(ScadaDbContext database, TimeProvider clock, IRealtimeUpdates updates,
    AlarmEntryReader reader)
{
    public async Task<OperationResult> AcknowledgeAsync(Guid id, string username, string[]? visibleSubsystems,
        CancellationToken cancellationToken)
    {
        if (!await reader.Visible(AlarmEntryReader.Entries(database).Where(item => item.Id == id), visibleSubsystems).AnyAsync(cancellationToken))
        {
            return OperationResult.Missing;
        }

        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<AlarmEvent> events = database.Set<AlarmEvent>().Where(item => item.Id == id);
        int updated = await events.Where(item => item.AcknowledgedAt == null).ExecuteUpdateAsync(setters => setters
            .SetProperty(item => item.AcknowledgedAt, timestamp)
            .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);

        if (updated > 0)
        {
            await updates.AlarmsChangedAsync();
            // 確認已寫入：即使請求中斷，仍要讓其他操作員停止彈窗與警報聲
            await updates.AlarmEventsAsync(await AlarmPushes.LoadAsync(database, [id], "acknowledged", CancellationToken.None));
        }

        return OperationResult.Applied;
    }

    /// <summary>
    /// 以單一指令確認範圍內截至 <paramref name="through"/> 發生的警報；他人已確認的保留原紀錄。
    /// 完成後只通知一次，由各操作席重新讀取。
    /// </summary>
    public async Task<int> AcknowledgeAllAsync(AlarmService.Filter filter, DateTimeOffset through, string username,
        string[]? visibleSubsystems, CancellationToken cancellationToken)
    {
        DateTime last = through.UtcDateTime;
        DateTime timestamp = clock.GetUtcNow().UtcDateTime;
        IQueryable<Guid> waiting = reader.Open(filter with { Acknowledged = false }, visibleSubsystems, visitor: false)
            .Where(item => item.RaisedAt <= last).Select(item => item.Id);
        int updated = await database.Set<AlarmEvent>()
            .Where(item => item.AcknowledgedAt == null && waiting.Contains(item.Id))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(item => item.AcknowledgedAt, timestamp)
                .SetProperty(item => item.AcknowledgedBy, username), cancellationToken);
        if (updated > 0)
        {
            await updates.AlarmsAcknowledgedAsync();
        }

        return updated;
    }
}
