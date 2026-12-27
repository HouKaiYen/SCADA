using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ScheduleService(ScadaDbContext database, IConfiguration configuration, TimeProvider clock, RoleAccess access)
{
    // 型別巢狀於服務內，是因為 API 文件的結構名稱由外層型別名稱組成
    /// <summary>控制對象。版本 2 以 <see cref="Kind"/>（control、arming）區分；舊格式以 <see cref="Action"/> 指定動作名稱。</summary>
    internal sealed record Target(Guid PointId,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Action = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Kind = null);

    /// <summary>時間列中一個對象的動作：Target 為 Targets 的索引，Value 只用於 set。</summary>
    internal sealed record EntryAction(int Target, string Op,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Value = null);

    /// <summary>時間列：案場時間 HH:mm；NextDay 表示在所屬那天的下一天執行。</summary>
    internal sealed record Entry(string Time, EntryAction[] Actions, bool NextDay = false);

    /// <summary>
    /// 排程定義。版本 2 為每週（<see cref="Days"/>）或單次（<see cref="Date"/>）的時間列；
    /// 舊格式只有首次時間、每週重複與各對象的動作名稱，沒有 <see cref="Entries"/>。
    /// </summary>
    internal sealed record Definition(Target[] Targets, DateOnly[]? Holidays = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Name = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Mode = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DayOfWeek[]? Days = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateOnly? Date = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Entry[]? Entries = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? FirstAt = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Weekly = null);

    internal sealed record Edit(int Revision, Definition? Definition);

    /// <summary>查看草稿與已發布版本；需要全部對象的查看權。</summary>
    public async Task<IResult> ViewAsync(Guid id, string actor, CancellationToken token)
    {
        (ManagedSchedule? row, Definition? draft, Definition? published) = await LoadAsync(id, token);
        if (row is null)
        {
            return Results.NotFound();
        }
        if (!await AuthorizedAsync(actor, "view", draft, published, null, token))
        {
            return Forbidden();
        }
        return Results.Ok(new { row.Id, row.Revision, row.Enabled, draft = Public(draft), published = Public(published) });
    }

    /// <summary>儲存草稿，尚無此排程時新增。依序檢查定義、權限、對象與版本。</summary>
    public async Task<IResult> EditAsync(Guid id, string actor, int revision, Definition? input, CancellationToken token)
    {
        (ManagedSchedule? row, Definition? draft, Definition? published) = await LoadAsync(id, token);
        if ((input is null ? "缺少排程定義" : ScheduleDefinitionRules.Validate(input)) is string error)
        {
            return Invalid(error);
        }
        if (!await AuthorizedAsync(actor, "edit", draft, published, input, token))
        {
            return Forbidden();
        }
        EquipmentSchedule[] targets = await ScheduleDefinitions.ResolveAsync(database, configuration, input!, token);
        if (!AllValid(targets))
        {
            return await InvalidAsync(input!, token);
        }
        if ((row?.Revision ?? 0) != revision)
        {
            return Results.Conflict();
        }

        string saved = JsonSerializer.Serialize(input, ScheduleDefinitions.Json);
        if (row is null)
        {
            row = new ManagedSchedule { Id = id, Draft = saved };
            database.Add(row);
        }
        row.Draft = saved;
        return await SaveRevisionAsync(row, token)
            ? Results.Ok(new { row.Id, row.Revision, row.Enabled })
            : Results.Conflict();
    }

    /// <summary>把草稿發布為新版本；<paramref name="summarize"/> 收到與前一版的時間差異，供稽核紀錄使用。</summary>
    public async Task<IResult> PublishAsync(Guid id, string actor, int revision, Action<string?> summarize,
        CancellationToken token)
    {
        (ManagedSchedule? row, Definition? draft, Definition? published) = await LoadAsync(id, token);
        if (row is null)
        {
            return Results.NotFound();
        }
        if (!await AuthorizedAsync(actor, "publish", draft, published, null, token))
        {
            return Forbidden();
        }
        EquipmentSchedule[] targets = await ScheduleDefinitions.ResolveAsync(database, configuration, draft!, token);
        if (!AllValid(targets))
        {
            return await InvalidAsync(draft!, token);
        }
        if (IsPast(draft!, targets))
        {
            return Invalid("單次排程的時間已過");
        }
        if (row.Revision != revision)
        {
            return Results.Conflict();
        }

        summarize(ScheduleDefinitions.DescribeTimeChange(published, draft!));
        row.Published = row.Draft;
        row.EffectiveAt = clock.GetUtcNow();
        return await SaveRevisionAsync(row, token)
            ? Results.Created($"/api/control/schedules/{row.Id}", new { row.Id, row.Revision, row.Enabled })
            : Results.Conflict();
    }

    /// <summary>
    /// 啟用或停用已發布版本。啟用只在沒有任何動作可執行時拒絕，無效的部分在時間點略過並記錄，與啟用中發生失效時相同；
    /// 尚未發布者不可啟用。
    /// </summary>
    public async Task<IResult> SetEnabledAsync(Guid id, string actor, int revision, bool enabled, CancellationToken token)
    {
        (ManagedSchedule? row, Definition? draft, Definition? published) = await LoadAsync(id, token);
        if (row is null)
        {
            return Results.NotFound();
        }
        if (!await AuthorizedAsync(actor, enabled ? "enable" : "disable", draft, published, null, token))
        {
            return Forbidden();
        }
        if (enabled && published is not null)
        {
            EquipmentSchedule[] targets = await ScheduleDefinitions.ResolveAsync(database, configuration, published, token);
            if (!targets.Any(target => target.Slots.Any(slot => slot.Valid)))
            {
                return Results.BadRequest();
            }
        }
        if (row.Revision != revision || (enabled && row.Published is null))
        {
            return Results.Conflict();
        }

        if (enabled && !row.Enabled)
        {
            row.EffectiveAt = clock.GetUtcNow();
        }
        row.Enabled = enabled;
        return await SaveRevisionAsync(row, token)
            ? Results.Ok(new { row.Id, row.Revision, row.Enabled, draft = Public(draft), published = Public(published) })
            : Results.Conflict();
    }

    public async Task<IResult> DeleteAsync(Guid id, string actor, int revision, CancellationToken token)
    {
        (ManagedSchedule? row, Definition? draft, Definition? published) = await LoadAsync(id, token);
        if (row is null)
        {
            return Results.NotFound();
        }
        if (!await AuthorizedAsync(actor, "delete", draft, published, null, token))
        {
            return Forbidden();
        }
        if (row.Revision != revision)
        {
            return Results.Conflict();
        }

        database.Remove(row);
        return await SaveRevisionAsync(row, token) ? Results.NoContent() : Results.Conflict();
    }

    private async Task<(ManagedSchedule? Row, Definition? Draft, Definition? Published)> LoadAsync(Guid id,
        CancellationToken token)
    {
        ManagedSchedule? row = await database.Set<ManagedSchedule>().SingleOrDefaultAsync(item => item.Id == id, token);
        return (row, ScheduleDefinitions.Read(row?.Draft, configuration),
            ScheduleDefinitions.Read(row?.Published, configuration));
    }

    /// <summary>版本號加一並儲存；他人已先修改或新增同一排程時為 false。</summary>
    private async Task<bool> SaveRevisionAsync(ManagedSchedule row, CancellationToken token)
    {
        row.Revision++;
        try
        {
            await database.SaveChangesAsync(token);
            return true;
        }
        catch (DbUpdateException failure) when (failure is DbUpdateConcurrencyException
            || failure.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return false;
        }
    }

    private static IResult Forbidden() => Results.StatusCode(StatusCodes.Status403Forbidden);

    /// <summary>400：整份排程的錯誤說明放在 errors 的空字串鍵。</summary>
    private static IResult Invalid(string error) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [""] = [error] }, title: "內容不符合規則");

    /// <summary>儲存草稿與發布要求全部對象與動作有效。</summary>
    private static bool AllValid(EquipmentSchedule[] targets) => targets.All(target => target.IsValid);

    /// <summary>對象或動作無效；色溫超出範圍時說明是哪個時間與可用範圍。</summary>
    private async Task<IResult> InvalidAsync(Definition definition, CancellationToken token) =>
        await ScheduleDefinitions.ColorTempProblemAsync(database, definition, token) is string error
            ? Invalid(error) : Results.BadRequest();

    /// <summary>單次排程已沒有任何可執行的時間點（全部已過或為假日例外）。</summary>
    private bool IsPast(Definition definition, EquipmentSchedule[] targets) =>
        definition.Mode == ScheduleDefinitionRules.OnceMode
        && !targets.Any(target => target.From(clock.GetUtcNow()).Any(occurrence => !occurrence.Holiday));

    /// <summary>帳號是否可查看此排程（草稿與發布版本的全部對象）。</summary>
    public Task<bool> CanViewAsync(string actor, Definition? draft, Definition? published, CancellationToken token) =>
        AuthorizedAsync(actor, "view", draft, published, null, token);

    /// <summary>
    /// 排程授權（以目標點位所屬設備判斷）：檢視需查看權；修改須對前後全部目標有調整排程時間，目標有增減另需增刪排程設備；
    /// 發布、啟用、停用為排程發布；刪除為增刪排程設備。任何一個目標未獲授權即整筆拒絕。
    /// </summary>
    private async Task<bool> AuthorizedAsync(string actor, string operation, Definition? draft, Definition? published,
        Definition? input, CancellationToken token)
    {
        string? role = await database.Accounts.Where(account => account.Username == actor)
            .Select(account => account.Role).SingleOrDefaultAsync(token);
        if (role == AccountsModule.Engineer)
        {
            return true;
        }
        if (role is null)
        {
            return false;
        }

        Guid[] Points(params Definition?[] definitions) =>
            [.. definitions.OfType<Definition>().SelectMany(definition => definition.Targets.Select(target => target.PointId)).Distinct()];

        Guid[] all = Points(draft, published, input);
        Dictionary<Guid, Guid> equipment = await database.Set<EquipmentPoint>().Where(point => all.Contains(point.PointId))
            .ToDictionaryAsync(point => point.PointId, point => point.EquipmentId, token);
        async Task<bool> AllowAsync(IEnumerable<Guid> points, string action)
        {
            foreach (Guid point in points)
            {
                if (!equipment.TryGetValue(point, out Guid id) || !await access.CanOnEquipmentAsync(actor, id, action, token))
                {
                    return false;
                }
            }
            return true;
        }

        switch (operation)
        {
            case "view":
                return await AllowAsync(all, RoleActions.View);
            case "edit":
                // 新排程的草稿為空，所有目標都算新增
                // 名稱不屬於時間表：改名視同改全部對象
                Guid[] changedPoints = draft?.Name is not null && draft.Name != input!.Name
                    ? all : ChangedPoints(draft, input!);
                return await AllowAsync(all, RoleActions.ScheduleTime) && await AllowAsync(changedPoints, RoleActions.ScheduleTargets);
            case "publish" or "enable" or "disable":
                return await AllowAsync(all, RoleActions.SchedulePublish);
            case "delete":
                return await AllowAsync(all, RoleActions.ScheduleTargets);
            default:
                return false;
        }
    }

    /// <summary>
    /// 對象或其各列動作（寫入值）有增減、改變的點位。只改星期、時間、單次日期與假日例外不算；
    /// 與前端相同，以時間列的順序比對各列動作。
    /// </summary>
    private static Guid[] ChangedPoints(Definition? before, Definition after)
    {
        static HashSet<(Guid Point, string Signature)> Signatures(Definition? definition) => definition is null ? [] :
            [.. definition.Targets.Select((target, index) => (target.PointId, $"{target.Kind}|" + string.Join(';',
                definition.Entries!.SelectMany((entry, row) => entry.Actions.Where(action => action.Target == index)
                    .Select(action => FormattableString.Invariant($"{row}:{action.Op}:{action.Value}"))))))];

        HashSet<(Guid Point, string Signature)> changed = Signatures(before);
        changed.SymmetricExceptWith(Signatures(after));
        return [.. changed.Select(item => item.Point).Distinct()];
    }

    /// <summary>API 只回版本 2 欄位；轉換保留的首次時間僅供執行端判斷起點。</summary>
    private static Definition? Public(Definition? definition) => definition is null ? null : definition with { FirstAt = null };
}
