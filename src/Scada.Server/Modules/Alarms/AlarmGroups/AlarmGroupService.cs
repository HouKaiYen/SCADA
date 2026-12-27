using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Alarms.PointRules;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Realtime;
using Scada.Server.Modules.Screens;
using Scada.Server.Modules.Site;

namespace Scada.Server.Modules.Alarms.AlarmGroups;

/// <summary>警報群組整份讀寫；儲存後以點位儲存相同的步驟重建規則來源。</summary>
internal sealed class AlarmGroupService(ScadaDbContext database, PointAlarms pointAlarms, AlarmRuleRemoval removal,
    RoleAccess access, IRealtimeUpdates updates, ScreenPointCache screens)
{
    private const int NameLength = 160;
    private const int CategoryLength = 80;
    private const int IconLength = 64;

    internal sealed record Member(Guid? PointId, long? Code);
    internal sealed record Input(Guid? Id, string? Name, string? Level, Guid? PageId, string? Category, string? Icon,
        Member[]? Members);
    internal sealed record Edit(int? Revision, Input[]? Groups);
    internal sealed record MemberView(Guid PointId, long? Code);
    internal sealed record Group(Guid Id, string Name, string Level, Guid? PageId, string? Category, string? Icon,
        MemberView[] Members);
    internal sealed record View(int Revision, Group[] Groups);

    /// <summary><paramref name="subsystems"/> 有值時只回傳這些子系統的成員，沒有可見成員的群組不列出。</summary>
    /// <remarks>群組名稱與頁面可能透露未公開的子系統，<paramref name="visitor"/> 只讀得到成員全部可見的群組。</remarks>
    public async Task<OperationResult> GetAsync(string[]? subsystems, bool visitor, CancellationToken token)
    {
        View view = await ReadAsync(token);
        if (subsystems is null)
        {
            return OperationResult.Completed(view);
        }

        HashSet<Guid> visible = await access.PointsInAsync(
            [.. view.Groups.SelectMany(group => group.Members).Select(member => member.PointId).Distinct()], subsystems, token);
        return OperationResult.Completed(view with
        {
            Groups = [.. view.Groups
                .Where(group => !visitor || group.Members.All(member => visible.Contains(member.PointId)))
                .Select(group => group with { Members = [.. group.Members.Where(member => visible.Contains(member.PointId))] })
                .Where(group => group.Members.Length > 0)]
        });
    }

    public async Task<OperationResult> SaveAsync(Edit input, Action<string> summarize, CancellationToken token)
    {
        if (input.Revision is not int revision || input.Groups is not { } groups || groups.Any(item => item is null))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        // 鎖住版本列：與其他群組儲存及點位儲存的規則同步依序進行
        int current = await database.Database
            .SqlQuery<int>($"SELECT revision AS \"Value\" FROM scada_alarm_group_revision WHERE singleton FOR UPDATE")
            .SingleAsync(token);
        if (current != revision || revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        ValidationFailure failure = await ValidateAsync(groups, token);
        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        View before = await ReadAsync(token);
        Group[] after = [.. groups.Select(item => new Group(item.Id!.Value, item.Name!.Trim(), item.Level!, item.PageId,
            Trimmed(item.Category), Trimmed(item.Icon),
            [.. item.Members!.Select(member => new MemberView(member.PointId!.Value, member.Code))]))];
        await removal.RemoveAsync([.. before.Groups.Select(group => group.Id).Except(after.Select(group => group.Id))], token);
        await WriteAsync(after, [.. before.Groups.Select(group => group.Id)], token);
        await pointAlarms.SyncAsync(
            [.. before.Groups.Concat(after).SelectMany(group => group.Members).Select(member => member.PointId).Distinct()],
            token);
        await database.Set<AlarmGroupRevision>().ExecuteUpdateAsync(
            update => update.SetProperty(item => item.Revision, revision + 1), token);
        await transaction.CommitAsync(token);
        // 成員以批次方式改寫，不經過內容儲存的攔截器
        screens.Invalidate();
        summarize(Summary(before.Groups, after));
        await removal.PublishAsync();
        await updates.AlarmsChangedAsync();
        await updates.AlarmGroupsChangedAsync();
        return OperationResult.Completed(await ReadAsync(token));
    }

    private async Task WriteAsync(Group[] groups, Guid[] existing, CancellationToken token)
    {
        await database.Set<AlarmGroupMember>().ExecuteDeleteAsync(token);
        foreach ((int position, Group group) in groups.Index())
        {
            int priority = PriorityOf(group.Level);
            if (existing.Contains(group.Id))
            {
                await database.Set<AlarmRule>().Where(rule => rule.Id == group.Id).ExecuteUpdateAsync(update => update
                    .SetProperty(rule => rule.Name, group.Name)
                    .SetProperty(rule => rule.Priority, priority)
                    .SetProperty(rule => rule.Icon, group.Icon), token);
                await database.Set<AlarmGroup>().Where(item => item.RuleId == group.Id).ExecuteUpdateAsync(update => update
                    .SetProperty(item => item.Category, group.Category)
                    .SetProperty(item => item.PageId, group.PageId)
                    .SetProperty(item => item.Position, position), token);
            }
            else
            {
                // 規則的分類是子系統，由同步步驟依成員改寫
                database.Add(new AlarmRule(group.Id, group.Name, AutomationAlarms.FallbackSubsystem, priority, null,
                    Icon: group.Icon));
                database.Add(new AlarmGroup(group.Id, group.Category, group.PageId, position));
            }

            database.AddRange(group.Members.Select(member =>
                new AlarmGroupMember(group.Id, member.PointId, member.Code)));
        }

        await database.SaveChangesAsync(token);
    }

    private async Task<ValidationFailure> ValidateAsync(Input[] groups, CancellationToken token)
    {
        ValidationFailure failure = new();
        Guid[] ids = [.. groups.Select(item => item.Id).OfType<Guid>()];
        // 識別碼不得是點位或連動產生的規則
        HashSet<Guid> taken = [.. await database.Set<AlarmRule>()
            .Where(rule => ids.Contains(rule.Id) && !database.Set<AlarmGroup>().Any(group => group.RuleId == rule.Id))
            .Select(rule => rule.Id).ToListAsync(token)];
        Guid[] pointIds = [.. groups.SelectMany(item => item.Members ?? [])
            .Select(member => member?.PointId).OfType<Guid>().Distinct()];
        Dictionary<Guid, string> pointNames = await database.Set<Point>().AsNoTracking()
            .Where(point => pointIds.Contains(point.Id)).ToDictionaryAsync(point => point.Id, point => point.Name, token);
        Guid[] pageIds = [.. groups.Select(item => item.PageId).OfType<Guid>().Distinct()];
        HashSet<Guid> pages = [.. await database.Set<SitePage>().Where(page => pageIds.Contains(page.Id))
            .Select(page => page.Id).ToListAsync(token)];
        HashSet<Guid> seen = [];
        Dictionary<(Guid, long?), string> claimed = [];
        foreach ((int index, Input item) in groups.Index())
        {
            string path = $"groups[{index}]";
            string name = item.Name?.Trim() ?? "";
            if (item.Id is not Guid id || !seen.Add(id) || taken.Contains(id))
            {
                failure.Add($"{path}.id", $"群組「{name}」的識別碼無效或重複");
            }
            if (name.Length is 0 or > NameLength)
            {
                failure.Add($"{path}.name", $"群組名稱須為 1 到 {NameLength} 字");
            }
            if (!AlarmService.Filter.Levels.Contains(item.Level))
            {
                failure.Add($"{path}.level", $"群組「{name}」的等級須為重大、一般或提示");
            }
            if (item.Category?.Trim().Length > CategoryLength || item.Icon?.Trim().Length > IconLength)
            {
                failure.Add(path, $"群組「{name}」的分類或圖示過長");
            }
            if (item.PageId is Guid page && !pages.Contains(page))
            {
                failure.Add($"{path}.pageId", $"群組「{name}」的所在頁面不存在");
            }
            if (item.Members is null)
            {
                failure.Add($"{path}.members", $"群組「{name}」缺少成員清單");
                continue;
            }

            foreach (Member? member in item.Members)
            {
                if (member?.PointId is not Guid pointId || !pointNames.TryGetValue(pointId, out string? pointName))
                {
                    failure.Add($"{path}.members", $"群組「{name}」引用不存在的點位 {member?.PointId}");
                }
                else if (!claimed.TryAdd((pointId, member.Code), name))
                {
                    failure.Add($"{path}.members",
                        $"群組「{name}」的成員「{pointName}」已在群組「{claimed[(pointId, member.Code)]}」中");
                }
            }
        }

        return failure;
    }

    private async Task<View> ReadAsync(CancellationToken token)
    {
        // 版本先讀：之間有人儲存時版本偏舊，以此版本送出會得到 409 而不是覆蓋
        int revision = await database.Set<AlarmGroupRevision>().AsNoTracking().Select(item => item.Revision)
            .SingleAsync(token);
        var rows = await (from entry in database.Set<AlarmGroup>().AsNoTracking()
                          join rule in database.Set<AlarmRule>().AsNoTracking() on entry.RuleId equals rule.Id
                          orderby entry.Position
                          select new { entry, rule }).ToListAsync(token);
        ILookup<Guid, AlarmGroupMember> members = (await database.Set<AlarmGroupMember>().AsNoTracking()
            .OrderBy(member => member.Id).ToListAsync(token)).ToLookup(member => member.RuleId);
        return new View(revision, [.. rows.Select(row => new Group(row.rule.Id, row.rule.Name,
            AlarmSnapshots.LevelOf(row.rule.Priority)!, row.entry.PageId, row.entry.Category, row.rule.Icon,
            [.. members[row.rule.Id].Select(member => new MemberView(member.PointId, member.Code))]))]);
    }

    private static string? Trimmed(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static int PriorityOf(string level) => level switch { "重大" => 1, "一般" => 3, _ => 5 };

    /// <summary>變更紀錄列出新增、修改、刪除的群組名稱。</summary>
    private static string Summary(Group[] before, Group[] after)
    {
        Dictionary<Guid, Group> old = before.ToDictionary(group => group.Id);
        HashSet<Guid> kept = [.. after.Select(group => group.Id)];
        (string Label, Group[] Groups)[] parts =
        [
            ("新增", [.. after.Where(group => !old.ContainsKey(group.Id))]),
            ("修改", [.. after.Where(group => old.TryGetValue(group.Id, out Group? previous) && !Same(previous, group))]),
            ("刪除", [.. before.Where(group => !kept.Contains(group.Id))])
        ];
        return string.Join("；", parts.Where(part => part.Groups.Length > 0)
            .Select(part => $"{part.Label}：{string.Join("、", part.Groups.Select(group => group.Name))}"));
    }

    private static bool Same(Group first, Group second) =>
        first with { Members = second.Members } == second && first.Members.ToHashSet().SetEquals(second.Members);
}
