using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

/// <summary>清單中的控制對象；Name 為「設備－點位」，Valid 為草稿與發布版本的動作都可執行。</summary>
internal sealed record ScheduleTargetView(string Kind, Guid PointId, string Name, string? SubsystemId, Guid? PageId, bool Valid);

internal sealed record ScheduleNextAction(string Kind, Guid PointId, double Value);

internal sealed record ScheduleNextRun(DateTimeOffset At, ScheduleNextAction[] Actions);

internal sealed record ScheduleListItem(Guid Id, int Revision, bool Enabled, ScheduleService.Definition Draft,
    ScheduleService.Definition? Published, bool HasUnpublishedChanges, ScheduleTargetView[] Targets, ScheduleNextRun? Next);

internal sealed record ScheduleOccurrenceAction(string Kind, Guid PointId, double Value, bool Valid);

internal sealed record ScheduleOccurrenceView(DateTimeOffset At, bool Holiday, ScheduleOccurrenceAction[] Actions);

/// <summary>排程清單與草稿的未來執行時間；查看權限與單筆排程相同。</summary>
internal sealed class ScheduleCatalog(ScadaDbContext database, IConfiguration configuration, TimeProvider clock,
    ScheduleService schedules, UpcomingSchedules upcoming)
{
    /// <summary>帳號可查看的排程（全部對象都有查看權），依名稱排序。</summary>
    public async Task<IReadOnlyList<ScheduleListItem>> ListAsync(string actor, CancellationToken token)
    {
        List<(ManagedSchedule Row, ScheduleService.Definition Draft, ScheduleService.Definition? Published)> visible = [];
        foreach (ManagedSchedule row in await database.Set<ManagedSchedule>().AsNoTracking().ToListAsync(token))
        {
            ScheduleService.Definition draft = ScheduleService.Read(row.Draft, configuration)!;
            ScheduleService.Definition? published = ScheduleService.Read(row.Published, configuration);
            if (await schedules.CanViewAsync(actor, draft, published, token))
            {
                visible.Add((row, draft, published));
            }
        }

        Guid[] points = [.. visible.SelectMany(item => item.Draft.Targets.Concat(item.Published?.Targets ?? []))
            .Select(target => target.PointId).Distinct()];
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking().Where(point => points.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        var equipment = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join item in database.Set<EquipmentItem>().AsNoTracking() on setting.EquipmentId equals item.Id
            where points.Contains(setting.PointId)
            select new { setting.PointId, item.Name, item.SubsystemId, item.PageId }).ToDictionaryAsync(item => item.PointId, token);
        ILookup<Guid, UpcomingRun> runs = (await upcoming.ReadAsync(_ => true, token)).ToLookup(run => run.ScheduleId);

        List<ScheduleListItem> result = [];
        foreach ((ManagedSchedule row, ScheduleService.Definition draft, ScheduleService.Definition? published) in visible)
        {
            Dictionary<(string Kind, Guid PointId), bool> validity = [];
            foreach (ScheduleService.Definition definition in new[] { draft, published }.OfType<ScheduleService.Definition>())
            {
                EquipmentSchedule[] resolved = await ScheduleService.ResolveAsync(database, configuration, definition, token);
                for (int index = 0; index < resolved.Length; index++)
                {
                    (string, Guid) key = (definition.Targets[index].Kind!, definition.Targets[index].PointId);
                    validity[key] = validity.GetValueOrDefault(key, true) && resolved[index].IsValid;
                }
            }

            ScheduleTargetView[] targets = [.. validity.Select(item =>
            {
                string point = pointNames.GetValueOrDefault(item.Key.PointId, "");
                return equipment.GetValueOrDefault(item.Key.PointId) is { } owner
                    ? new ScheduleTargetView(item.Key.Kind, item.Key.PointId, $"{owner.Name}－{point}", owner.SubsystemId,
                        owner.PageId, item.Value)
                    : new ScheduleTargetView(item.Key.Kind, item.Key.PointId, point, null, null, item.Value);
            })];
            ScheduleNextRun? next = runs[row.Id].GroupBy(run => run.At).MinBy(group => group.Key) is { } first
                ? new(first.Key, [.. first.Select(run => new ScheduleNextAction(Kind(run.Kind), run.PointId, run.Value))])
                : null;
            result.Add(new(row.Id, row.Revision, row.Enabled, draft with { FirstAt = null },
                published is null ? null : published with { FirstAt = null },
                published is null || JsonSerializer.Serialize(draft, ScheduleService.Json)
                    != JsonSerializer.Serialize(published, ScheduleService.Json),
                targets, next));
        }

        return [.. result.OrderBy(item => item.Draft.Name, StringComparer.Ordinal).ThenBy(item => item.Id)];
    }

    /// <summary>草稿自現在起 days 天內的執行時間點，含假日例外；找不到排程為 404、無查看權為 403。</summary>
    public async Task<IResult> OccurrencesAsync(Guid id, string actor, int days, CancellationToken token)
    {
        ManagedSchedule? row = await database.Set<ManagedSchedule>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, token);
        if (row is null)
        {
            return Results.NotFound();
        }

        ScheduleService.Definition draft = ScheduleService.Read(row.Draft, configuration)!;
        if (!await schedules.CanViewAsync(actor, draft, ScheduleService.Read(row.Published, configuration), token))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        EquipmentSchedule[] targets = await ScheduleService.ResolveAsync(database, configuration, draft, token);
        DateTimeOffset now = clock.GetUtcNow(), end = now.AddDays(days);
        return Results.Ok(targets
            .SelectMany(target => target.From(now).TakeWhile(item => item.At < end).Select(item => (target, item)))
            .GroupBy(entry => entry.item.At)
            .OrderBy(group => group.Key)
            .Select(group => new ScheduleOccurrenceView(group.Key, group.All(entry => entry.item.Holiday),
                [.. group.Select(entry => new ScheduleOccurrenceAction(Kind(entry.target.Kind), entry.target.PointId,
                    entry.item.Value, entry.item.Valid))]))
            .ToArray());
    }

    private static string Kind(EquipmentControlKind kind) => kind == EquipmentControlKind.Arming
        ? ScheduleDefinitionRules.ArmingKind : ScheduleDefinitionRules.ControlKind;
}
