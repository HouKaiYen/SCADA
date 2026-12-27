using Scada.Server.Modules.DataImport.PointTable;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.ControlGroups;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.EquipmentControl.VirtualButtons;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ScheduleService(ScadaDbContext database, IConfiguration configuration, TimeProvider clock, RoleAccess access)
{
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
    /// <summary>點位警報開關的排程動作：arm 開啟、disarm 關閉。</summary>
    internal const string ArmAction = "arm", DisarmAction = "disarm";
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IResult> ExecuteAsync(Guid id, string actor, string operation, int revision, Definition? input,
        CancellationToken token, Action<string?>? summarize = null)
    {
        ManagedSchedule? row = await database.Set<ManagedSchedule>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (row is null && operation != "edit")
        {
            return Results.NotFound();
        }

        Definition? draft = Read(row?.Draft, configuration);
        Definition? published = Read(row?.Published, configuration);
        if (operation == "edit" && (input is null ? "缺少排程定義" : ScheduleDefinitionRules.Validate(input)) is string error)
        {
            return Results.BadRequest(new { error });
        }
        if (!await AuthorizedAsync(actor, operation, draft, published, input, token))
        {
            return Results.StatusCode(403);
        }

        Definition? effective = operation switch { "edit" => input, "publish" => draft, "enable" => published, _ => null };
        if (effective is not null)
        {
            EquipmentSchedule[] targets = await ResolveAsync(database, configuration, effective, token);
            if (!IsAcceptable(operation, targets))
            {
                return Results.BadRequest();
            }
            if (operation == "publish" && IsPast(effective, targets))
            {
                return Results.BadRequest(new { error = "單次排程的時間已過" });
            }
        }

        if (operation == "view")
        {
            return Results.Ok(new { row!.Id, row.Revision, row.Enabled, draft = Public(draft), published = Public(published) });
        }
        if ((row?.Revision ?? 0) != revision)
        {
            return Results.Conflict();
        }
        if (row is null)
        {
            row = new ManagedSchedule { Id = id, Draft = JsonSerializer.Serialize(input, Json) };
            database.Add(row);
        }

        switch (operation)
        {
            case "edit":
                row.Draft = JsonSerializer.Serialize(input, Json);
                break;
            case "publish":
                summarize?.Invoke(ScheduleTimeChange.Describe(published, draft!));
                row.Published = row.Draft;
                row.EffectiveAt = clock.GetUtcNow();
                break;
            case "enable" when row.Published is not null:
                if (!row.Enabled) row.EffectiveAt = clock.GetUtcNow();
                row.Enabled = true;
                break;
            case "disable":
                row.Enabled = false;
                break;
            case "delete":
                database.Remove(row);
                break;
            default:
                return Results.Conflict();
        }

        row.Revision++;
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateException failure) when (failure is DbUpdateConcurrencyException
            || failure.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return Results.Conflict();
        }
        return operation switch
        {
            "delete" => Results.NoContent(),
            "publish" => Results.Created($"/api/control/schedules/{row.Id}", new { row.Id, row.Revision, row.Enabled }),
            "enable" or "disable" => Results.Ok(new
            {
                row.Id,
                row.Revision,
                row.Enabled,
                draft = Public(draft),
                published = Public(Read(row.Published, configuration))
            }),
            _ => Results.Ok(new { row.Id, row.Revision, row.Enabled }),
        };
    }

    /// <summary>
    /// 儲存草稿與發布要求全部對象與動作有效；啟用已發布版本只在沒有任何動作可執行時拒絕，
    /// 無效的部分在時間點略過並記錄，與啟用中發生失效時相同。
    /// </summary>
    private static bool IsAcceptable(string operation, EquipmentSchedule[] targets) => operation == "enable"
        ? targets.Any(target => target.Slots.Any(slot => slot.Valid))
        : targets.All(target => target.IsValid);

    /// <summary>單次排程已沒有任何可執行的時間點（全部已過或為假日例外）。</summary>
    private bool IsPast(Definition definition, EquipmentSchedule[] targets) =>
        definition.Mode == ScheduleDefinitionRules.OnceMode
        && !targets.Any(target => target.From(clock.GetUtcNow()).Any(occurrence => !occurrence.Holiday));

    /// <summary>帳號是否可查看此排程（草稿與發布版本的全部對象）。</summary>
    public Task<bool> CanViewAsync(string actor, Definition? draft, Definition? published, CancellationToken token) =>
        AuthorizedAsync(actor, "view", draft, published, null, token);

    /// <summary>排程顯示名稱；舊格式沒有名稱時以識別碼前 8 碼代替。</summary>
    internal static string DisplayName(Guid id, Definition definition) => definition.Name ?? "排程 " + id.ToString()[..8];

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

    /// <summary>讀取保存的定義，舊格式轉為版本 2（動作名稱依目前控制設定轉為寫入值）。</summary>
    internal static Definition? Read(string? value, IConfiguration configuration) => value is null ? null
        : ScheduleDefinitionRules.Upgrade(JsonSerializer.Deserialize<Definition>(value, Json)!,
            ScheduleDefinitionRules.SiteTimeZone(configuration),
            (point, action) => double.TryParse(configuration[$"EquipmentControl:Points:{point}:ManualActions:{action}"],
                NumberStyles.Float, CultureInfo.InvariantCulture, out double configured) && double.IsFinite(configured)
                    ? configured : null);

    /// <summary>API 只回版本 2 欄位；轉換保留的首次時間僅供執行端判斷起點。</summary>
    private static Definition? Public(Definition? definition) => definition is null ? null : definition with { FirstAt = null };

    /// <summary>
    /// 各控制對象的時間表，並依目前資料庫控制設定標示無效的對象與動作。可控制對象為可寫入的設備點位，
    /// 或 appsettings 設定可寫入的非計算（模擬）點位；警報開關為提供警報開關的點位。
    /// </summary>
    internal static async Task<EquipmentSchedule[]> ResolveAsync(ScadaDbContext database, IConfiguration configuration,
        Definition definition, CancellationToken token)
    {
        Guid[] ids = [.. definition.Targets.Select(item => item.PointId)];
        Dictionary<Guid, Func<bool, double, bool>> equipment =
            await ControlTargetReader.EquipmentActionsAsync(database, ids, token);
        HashSet<Guid> simulated = [.. (await database.Set<Point>()
            .Where(point => ids.Contains(point.Id) && point.Enabled && !point.IsCalculated)
            .Select(point => point.Id).ToListAsync(token))
            .Where(id => configuration.GetValue<bool>($"EquipmentControl:Points:{id}:Writable"))];
        HashSet<Guid> armable = [.. await (
            from setting in database.Set<EquipmentPoint>()
            join alarm in database.Set<PointAlarm>() on setting.PointId equals alarm.PointId
            where ids.Contains(setting.PointId) && alarm.Enabled && alarm.ArmingSwitch
            select setting.PointId).ToListAsync(token)];
        // 按鈕型只能按下（1），開關型可指定關或開（0、1）
        Dictionary<Guid, bool> switches = await database.Set<VirtualButton>().Where(button => ids.Contains(button.Id))
            .ToDictionaryAsync(button => button.Id, button => button.Kind == VirtualButtonKinds.Switch, token);
        HashSet<Guid> groups = [.. await database.Set<ControlGroup>().Where(group => ids.Contains(group.Id))
            .Select(group => group.Id).ToListAsync(token)];
        TimeZoneInfo zone = ScheduleDefinitionRules.SiteTimeZone(configuration);
        return [.. definition.Targets.Select((target, index) =>
        {
            Func<string, double, bool>? accepts =
                target.Kind == VirtualTargets.ButtonKind
                    ? switches.TryGetValue(target.PointId, out bool toggle)
                        ? (_, value) => value == 1 || (toggle && value == 0) : null
                : target.Kind == VirtualTargets.GroupKind
                    ? groups.Contains(target.PointId) ? (_, value) => value == 1 : null
                : target.Kind == ScheduleDefinitionRules.ArmingKind
                    ? armable.Contains(target.PointId) ? (_, _) => true : null
                : equipment.TryGetValue(target.PointId, out Func<bool, double, bool>? control)
                    ? (op, value) => control(op == ScheduleDefinitionRules.PulseOp, value)
                : simulated.Contains(target.PointId) ? (op, _) => op == ScheduleDefinitionRules.SetOp : null;
            return EquipmentSchedule.For(definition, index, zone, accepts ?? ((_, _) => false))
                with { TargetValid = accepts is not null };
        })];
    }
}
