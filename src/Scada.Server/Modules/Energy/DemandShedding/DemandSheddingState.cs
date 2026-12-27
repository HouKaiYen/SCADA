using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.DemandShedding;

internal sealed record DemandStageState(int Stage, DateTime? ShedAt);

internal sealed record DemandCommandView(Guid EquipmentId, string EquipmentName, string Result, string? Reason,
    string? Feedback);

internal sealed record DemandEventView(int Stage, string Direction, DateTime At, double? DemandKw,
    DemandCommandView[] Commands);

/// <summary>DemandKw 為 null 代表目前讀不到需量；Events 由新到舊。</summary>
internal sealed record DemandStateView(bool Enabled, double? DemandKw, DemandStageState[] Stages, DemandEventView[] Events);

internal sealed class DemandSheddingState(ScadaDbContext database, DemandSheddingSettingsService settings, DemandMeter meter)
{
    private const int RecentEvents = 20;

    public async Task<DemandStateView> ReadAsync(CancellationToken token)
    {
        DemandSettingsView view = await settings.ReadAsync(token);
        Dictionary<int, DateTime> shed = await (
            from active in database.Set<DemandSheddingActiveStage>()
            join occurrence in database.Set<DemandSheddingEvent>() on active.EventId equals occurrence.Id
            select new { active.Stage, occurrence.OccurredAt }).ToDictionaryAsync(item => item.Stage, item => item.OccurredAt, token);
        List<DemandSheddingEvent> events = await database.Set<DemandSheddingEvent>().AsNoTracking()
            .OrderByDescending(item => item.OccurredAt).Take(RecentEvents).ToListAsync(token);
        Guid[] ids = [.. events.Select(item => item.Id)];
        ILookup<Guid, DemandSheddingCommand> commands = (await database.Set<DemandSheddingCommand>().AsNoTracking()
                .Where(item => ids.Contains(item.EventId)).OrderBy(item => item.Position).ToListAsync(token))
            .ToLookup(item => item.EventId);
        return new DemandStateView(view.Enabled, await meter.ReadAsync(view.SourceId, token),
            [.. Enumerable.Range(1, view.StageCount).Union(shed.Keys).Order()
                .Select(stage => new DemandStageState(stage, shed.TryGetValue(stage, out DateTime at) ? at : null))],
            [.. events.Select(item => new DemandEventView(item.Stage, item.Direction, item.OccurredAt, item.DemandKw,
                [.. commands[item.Id].Select(command => new DemandCommandView(command.EquipmentId, command.EquipmentName,
                    command.Result, command.Reason, command.Feedback))]))]);
    }
}
