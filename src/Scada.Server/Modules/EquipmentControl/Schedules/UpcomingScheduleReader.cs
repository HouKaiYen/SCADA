using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>一筆排程中一個控制對象下一個會送出命令的時間點。</summary>
internal sealed record UpcomingRun(Guid ScheduleId, string Name, Guid PointId, EquipmentControlKind Kind, DateTimeOffset At,
    double Value);

/// <summary>已發布且啟用的排程各對象的下一次執行；與排程執行相同，略過假日例外與無效的對象。</summary>
internal sealed class UpcomingScheduleReader(ScadaDbContext database, IConfiguration configuration, TimeProvider clock)
{
    /// <summary>只解析含有 <paramref name="relevant"/> 對象的排程，回傳這些對象的下一次執行。</summary>
    public async Task<List<UpcomingRun>> ReadAsync(Func<ScheduleService.Target, bool> relevant, CancellationToken token)
    {
        DateTimeOffset now = clock.GetUtcNow();
        List<UpcomingRun> runs = [];
        List<ManagedSchedule> schedules = await database.Set<ManagedSchedule>().AsNoTracking()
            .Where(item => item.Enabled && item.Published != null).ToListAsync(token);
        foreach (ManagedSchedule row in schedules)
        {
            ScheduleService.Definition definition = ScheduleDefinitions.Read(row.Published, configuration)!;
            if (!definition.Targets.Any(relevant))
            {
                continue;
            }

            EquipmentSchedule[] targets = await ScheduleDefinitions.ResolveAsync(database, configuration, definition, token);
            DateTimeOffset from = row.EffectiveAt > now ? row.EffectiveAt.Value : now;
            string name = ScheduleDefinitions.DisplayName(row.Id, definition);
            for (int index = 0; index < targets.Length; index++)
            {
                if (relevant(definition.Targets[index]) && targets[index].GetUpcoming(from) is { } upcoming)
                {
                    runs.Add(new(row.Id, name, targets[index].PointId, targets[index].Kind, upcoming.At, upcoming.Value));
                }
            }
        }

        return runs;
    }
}
