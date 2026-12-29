using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Scada.Server.Database;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>PointId 為空代表保留 Position 指定的既有失效成員。</summary>
internal sealed record GroupMemberInput(Guid? PointId, double Value, int? Position = null);

internal sealed record ControlGroupInput(int Revision, string? Name, GroupMemberInput[]? Members);

internal sealed record GroupMemberView(int Position, Guid? PointId, double Value, string EquipmentName, string PointName,
    bool Valid);

internal sealed record ControlGroupView(Guid Id, int Revision, string Name, GroupMemberView[] Members, int InvalidCount);

/// <summary>控制群組的建立、清單與刪除；權限由入口檢查。</summary>
internal sealed class ControlGroupService(ScadaDbContext database, IConfiguration configuration)
{
    private const int MaxName = 40;
    private const int MaxMembers = 200;

    /// <summary>只列出全部有效成員都在可查看子系統內的群組；null 表示全部可看。</summary>
    public async Task<IReadOnlyList<ControlGroupView>> ListAsync(string[]? visibleSubsystems, CancellationToken token)
    {
        List<ControlGroup> groups = await database.Set<ControlGroup>().AsNoTracking()
            .OrderBy(group => group.Name).ThenBy(group => group.Id).ToListAsync(token);
        return await ViewsAsync(groups, visibleSubsystems, token);
    }

    public async Task<OperationResult> GetAsync(Guid id, string[]? visibleSubsystems, CancellationToken token)
    {
        ControlGroup? group = await database.Set<ControlGroup>().AsNoTracking().SingleOrDefaultAsync(item => item.Id == id, token);
        return group is not null && await ViewsAsync([group], visibleSubsystems, token) is [ControlGroupView view]
            ? OperationResult.Completed(view)
            : OperationResult.Missing;
    }

    public async Task<OperationResult> SaveAsync(Guid id, ControlGroupInput input, CancellationToken token)
    {
        string name = input.Name?.Trim() ?? "";
        ValidationFailure failure = new();
        if (id == Guid.Empty || input.Revision < 0)
        {
            failure.Add("", "識別碼或修訂號不正確");
        }

        if (name.Length is 0 or > MaxName)
        {
            failure.Add("name", $"名稱必填且不超過 {MaxName} 字");
        }

        if (input.Members is not { Length: <= MaxMembers } members || members.Any(member => member is null))
        {
            failure.Add("members", $"成員不可超過 {MaxMembers} 個");
            return OperationResult.Rejected(failure);
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        ControlGroup? group = await database.Set<ControlGroup>().FindAsync([id], token);
        if ((group?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (await database.Set<ControlGroup>().AnyAsync(item => item.Id != id && item.Name == name, token))
        {
            return NameTaken;
        }

        List<ControlGroupMember> existing = await database.Set<ControlGroupMember>().AsNoTracking()
            .Where(member => member.GroupId == id).ToListAsync(token);
        List<ControlGroupMember>? rows = await MembersAsync(id, members, existing, failure, token);
        if (rows is null)
        {
            return OperationResult.Rejected(failure);
        }

        if (group is null)
        {
            group = new ControlGroup { Id = id, Name = name, Revision = 1 };
            database.Add(group);
        }
        else
        {
            group.Revision++;
            group.Name = name;
        }

        try
        {
            await database.Set<ControlGroupMember>().Where(member => member.GroupId == id).ExecuteDeleteAsync(token);
            database.AddRange(rows);
            await database.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "ux_control_groups_name"
        })
        {
            return NameTaken;
        }

        return OperationResult.Completed((await ViewsAsync([group], null, token))[0]);
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        ControlGroup? group = await database.Set<ControlGroup>().FindAsync([id], token);
        if (group is null)
        {
            return OperationResult.Missing;
        }

        if (group.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        VirtualTargetUser[] users = await VirtualTargetUsage.LockAndReadAsync(database, configuration,
            VirtualTargets.GroupKind, id, token);
        if (users.Length > 0)
        {
            return OperationResult.ConflictBecause("inUse", "群組正在被連動或排程使用，請先移除引用。", users);
        }

        database.Remove(group);
        await database.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return OperationResult.Applied;
    }

    private static OperationResult NameTaken => OperationResult.ConflictBecause("nameTaken", "已有同名控制群組。");

    /// <summary>
    /// 依請求組出成員列。新成員須是可控制的點位且值符合目前設定；已在群組內、之後變成不可控制的成員可原樣保留。
    /// 不合法時回傳 null，問題寫入 failure。
    /// </summary>
    private async Task<List<ControlGroupMember>?> MembersAsync(Guid groupId, GroupMemberInput[] members,
        List<ControlGroupMember> existing, ValidationFailure failure, CancellationToken token)
    {
        Guid[] ids = [.. members.Select(member => member.PointId).OfType<Guid>()];
        if (ids.Distinct().Count() != ids.Length)
        {
            failure.Add("members", "同一點位不可重複加入");
            return null;
        }

        Dictionary<Guid, GroupTarget> targets = await GroupTargetReader.ReadAsync(database, configuration, ids, token);
        List<ControlGroupMember> rows = [];
        for (int index = 0; index < members.Length; index++)
        {
            GroupMemberInput member = members[index];
            ControlGroupMember? previous = member.PointId is Guid point
                ? existing.Find(item => item.PointId == point)
                : existing.Find(item => item.PointId == null && item.Position == member.Position);
            if (member.PointId is Guid id && targets.TryGetValue(id, out GroupTarget? target))
            {
                if (target.ToRaw(member.Value) is null)
                {
                    failure.Add($"members[{index}].value", "值不符合點位的設定");
                    continue;
                }

                rows.Add(Row(id, member.Value, target.EquipmentName, target.PointName));
            }
            else if (previous is not null && double.IsFinite(member.Value))
            {
                rows.Add(Row(previous.PointId, previous.PointId is null ? previous.Value : member.Value,
                    previous.EquipmentName, previous.PointName));
            }
            else
            {
                failure.Add($"members[{index}].pointId", "點位不存在或不可控制");
            }
        }

        return failure.HasErrors ? null : rows;

        ControlGroupMember Row(Guid? pointId, double value, string equipment, string point) => new()
        {
            GroupId = groupId,
            Position = rows.Count,
            PointId = pointId,
            Value = value,
            EquipmentName = equipment,
            PointName = point
        };
    }

    private async Task<ControlGroupView[]> ViewsAsync(List<ControlGroup> groups, string[]? visibleSubsystems,
        CancellationToken token)
    {
        Guid[] ids = [.. groups.Select(group => group.Id)];
        List<ControlGroupMember> members = await database.Set<ControlGroupMember>().AsNoTracking()
            .Where(member => ids.Contains(member.GroupId)).OrderBy(member => member.Position).ToListAsync(token);
        Dictionary<Guid, GroupTarget> targets = await GroupTargetReader.ReadAsync(database, configuration,
            [.. members.Select(member => member.PointId).OfType<Guid>().Distinct()], token);
        ILookup<Guid, ControlGroupMember> byGroup = members.ToLookup(member => member.GroupId);
        return [.. groups
            .Where(group => visibleSubsystems is null || byGroup[group.Id].All(member => member.PointId is not Guid point
                || (targets.GetValueOrDefault(point)?.SubsystemId is { } owner && visibleSubsystems.Contains(owner))))
            .Select(group =>
            {
                GroupMemberView[] views = [.. byGroup[group.Id].Select(member =>
                {
                    GroupTarget? target = member.PointId is Guid point ? targets.GetValueOrDefault(point) : null;
                    return new GroupMemberView(member.Position, member.PointId, member.Value,
                        target?.EquipmentName ?? member.EquipmentName, target?.PointName ?? member.PointName,
                        target?.ToRaw(member.Value) is not null);
                })];
                return new ControlGroupView(group.Id, group.Revision, group.Name, views, views.Count(view => !view.Valid));
            })];
    }
}
