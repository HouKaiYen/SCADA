using System.Text.Json;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Accounts.Visitors;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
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
    ScheduleService schedules, UpcomingSchedules upcoming, RoleAccess access)
{
    /// <summary>
    /// 可查看的排程（全部對象都有查看權），依名稱排序。訪客只看得到已發布的內容，未發布的草稿不回傳。
    /// </summary>
    public async Task<IReadOnlyList<ScheduleListItem>> ListAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        List<(ManagedSchedule Row, ScheduleService.Definition Draft, ScheduleService.Definition? Published)> visible =
            await VisibleAsync(principal, token);

        Guid[] points = [.. visible.SelectMany(item => item.Draft.Targets.Concat(item.Published?.Targets ?? []))
            .Select(target => target.PointId).Distinct()];
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking().Where(point => points.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        var equipment = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join item in database.Set<EquipmentItem>().AsNoTracking() on setting.EquipmentId equals item.Id
            where points.Contains(setting.PointId)
            select new { setting.PointId, item.Name, item.SubsystemId, item.PageId }).ToDictionaryAsync(item => item.PointId, token);
        Dictionary<Guid, VirtualButton> buttons = await database.Set<VirtualButton>().AsNoTracking()
            .Where(button => points.Contains(button.Id)).ToDictionaryAsync(button => button.Id, token);
        Dictionary<Guid, string> groups = await database.Set<ControlGroup>().AsNoTracking()
            .Where(group => points.Contains(group.Id)).ToDictionaryAsync(group => group.Id, group => group.Name, token);
        ScheduleTargetView TargetView((string Kind, Guid PointId) key, bool valid)
        {
            if (key.Kind == VirtualTargets.ButtonKind)
            {
                VirtualButton? button = buttons.GetValueOrDefault(key.PointId);
                return new(key.Kind, key.PointId, $"虛擬按鍵－{button?.Name}", button?.SubsystemId, button?.PageId, valid);
            }

            if (key.Kind == VirtualTargets.GroupKind)
            {
                return new(key.Kind, key.PointId, $"群組－{groups.GetValueOrDefault(key.PointId)}", null, null, valid);
            }

            string point = pointNames.GetValueOrDefault(key.PointId, "");
            return equipment.GetValueOrDefault(key.PointId) is { } owner
                ? new(key.Kind, key.PointId, $"{owner.Name}－{point}", owner.SubsystemId, owner.PageId, valid)
                : new(key.Kind, key.PointId, point, null, null, valid);
        }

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

            ScheduleTargetView[] targets = [.. validity.Select(item => TargetView(item.Key, item.Value))];
            ScheduleNextRun? next = runs[row.Id].GroupBy(run => run.At).MinBy(group => group.Key) is { } first
                ? new(first.Key, [.. first.Select(run => new ScheduleNextAction(ScheduleDefinitionRules.KindOf(run.Kind), run.PointId, run.Value))])
                : null;
            result.Add(new(row.Id, row.Revision, row.Enabled, draft with { FirstAt = null },
                published is null ? null : published with { FirstAt = null },
                published is null || JsonSerializer.Serialize(draft, ScheduleService.Json)
                    != JsonSerializer.Serialize(published, ScheduleService.Json),
                targets, next));
        }

        return [.. result.OrderBy(item => item.Draft.Name, StringComparer.Ordinal).ThenBy(item => item.Id)];
    }

    /// <summary>可查看的排程識別碼；控制紀錄只向訪客顯示這些排程的名稱與下一次執行。</summary>
    public async Task<IReadOnlySet<Guid>> VisibleIdsAsync(ClaimsPrincipal principal, CancellationToken token) =>
        (await VisibleAsync(principal, token)).Select(item => item.Row.Id).ToHashSet();

    /// <summary>訪客查看單一排程：只有已發布的內容。</summary>
    public async Task<IResult> PublishedAsync(Guid id, ClaimsPrincipal visitor, CancellationToken token)
    {
        (IResult? rejected, ManagedSchedule? row, ScheduleService.Definition? content) = await FindAsync(id, visitor, token);
        if (rejected is not null)
        {
            return rejected;
        }
        ScheduleService.Definition published = content! with { FirstAt = null };
        return Results.Ok(new { row!.Id, row.Revision, row.Enabled, draft = published, published });
    }

    /// <summary>草稿（訪客為已發布內容）自現在起 days 天內的執行時間點，含假日例外；找不到排程為 404、無查看權為 403。</summary>
    public async Task<IResult> OccurrencesAsync(Guid id, ClaimsPrincipal principal, int days, CancellationToken token)
    {
        (IResult? rejected, _, ScheduleService.Definition? content) = await FindAsync(id, principal, token);
        if (rejected is not null)
        {
            return rejected;
        }
        ScheduleService.Definition draft = content!;

        EquipmentSchedule[] targets = await ScheduleService.ResolveAsync(database, configuration, draft, token);
        DateTimeOffset now = clock.GetUtcNow(), end = now.AddDays(days);
        return Results.Ok(targets
            .SelectMany(target => target.From(now).TakeWhile(item => item.At < end).Select(item => (target, item)))
            .GroupBy(entry => entry.item.At)
            .OrderBy(group => group.Key)
            .Select(group => new ScheduleOccurrenceView(group.Key, group.All(entry => entry.item.Holiday),
                [.. group.Select(entry => new ScheduleOccurrenceAction(ScheduleDefinitionRules.KindOf(entry.target.Kind), entry.target.PointId,
                    entry.item.Value, entry.item.Valid))]))
            .ToArray());
    }

    private async Task<List<(ManagedSchedule Row, ScheduleService.Definition Draft, ScheduleService.Definition? Published)>>
        VisibleAsync(ClaimsPrincipal principal, CancellationToken token)
    {
        List<(ManagedSchedule, ScheduleService.Definition, ScheduleService.Definition?)> visible = [];
        foreach (ManagedSchedule row in await database.Set<ManagedSchedule>().AsNoTracking().ToListAsync(token))
        {
            ScheduleService.Definition draft = ScheduleService.Read(row.Draft, configuration)!;
            ScheduleService.Definition? published = ScheduleService.Read(row.Published, configuration);
            if (!VisitorPrincipal.Is(principal))
            {
                if (await schedules.CanViewAsync(principal.Identity!.Name!, draft, published, token))
                {
                    visible.Add((row, draft, published));
                }
            }
            else if (published is not null && await VisitorCanViewAsync(principal, draft, published, token))
            {
                visible.Add((row, published, published));
            }
        }
        return visible;
    }

    /// <summary>回傳要顯示的內容（帳號為草稿、訪客為已發布版本），或拒絕的回應。</summary>
    private async Task<(IResult? Rejected, ManagedSchedule? Row, ScheduleService.Definition? Content)> FindAsync(Guid id,
        ClaimsPrincipal principal, CancellationToken token)
    {
        ManagedSchedule? row = await database.Set<ManagedSchedule>().AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, token);
        bool visitor = VisitorPrincipal.Is(principal);
        if (row is null || (visitor && row.Published is null))
        {
            return (Results.NotFound(), null, null);
        }

        ScheduleService.Definition draft = ScheduleService.Read(row.Draft, configuration)!;
        ScheduleService.Definition? published = ScheduleService.Read(row.Published, configuration);
        bool allowed = visitor
            ? await VisitorCanViewAsync(principal, draft, published!, token)
            : await schedules.CanViewAsync(principal.Identity!.Name!, draft, published, token);
        return allowed ? (null, row, visitor ? published : draft) : (Results.StatusCode(StatusCodes.Status403Forbidden), null, null);
    }

    /// <summary>草稿與發布版本的全部對象都屬於開放的子系統；任何一個不是就整筆不顯示。</summary>
    private async Task<bool> VisitorCanViewAsync(ClaimsPrincipal visitor, ScheduleService.Definition draft,
        ScheduleService.Definition published, CancellationToken token)
    {
        Guid[] points = [.. draft.Targets.Concat(published.Targets).Select(target => target.PointId).Distinct()];
        string[] open = await access.VisibleSubsystemsAsync(visitor, token) ?? [];
        return (await access.PointsInAsync(points, open, token)).Count == points.Length;
    }
}
