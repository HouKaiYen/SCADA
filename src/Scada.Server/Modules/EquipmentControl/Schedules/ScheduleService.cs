using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Equipment;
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
    internal sealed record Resolved(Guid DeviceId, string Action, EquipmentSchedule Schedule);
    /// <summary>點位警報開關的排程動作：arm 開啟、disarm 關閉；其餘動作名稱對應設備控制設定。</summary>
    internal const string ArmAction = "arm", DisarmAction = "disarm";
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IResult> ExecuteAsync(Guid id, string actor, string operation, int revision, Definition? input,
        CancellationToken token)
    {
        ManagedSchedule? row = await database.Set<ManagedSchedule>().SingleOrDefaultAsync(item => item.Id == id, token);
        if (row is null && operation != "edit")
        {
            return Results.NotFound();
        }

        Definition? draft = Read(row?.Draft);
        Definition? published = Read(row?.Published);
        if (operation == "edit" && !Valid(input))
        {
            return Results.BadRequest();
        }
        Definition[] definitions = new[] { draft, published, input }.OfType<Definition>().ToArray();
        if (!await AuthorizedAsync(actor, operation, draft, published, input, token))
        {
            return Results.StatusCode(403);
        }

        Definition? effective = operation switch { "edit" => input, "publish" => draft, "enable" => published, _ => null };
        if (effective is not null && await ResolveAsync(database, configuration, effective, token) is null)
        {
            return Results.BadRequest();
        }

        if (operation == "view")
        {
            return Results.Ok(new { row!.Id, row.Revision, row.Enabled, draft, published });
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
        catch (DbUpdateException error) when (error is DbUpdateConcurrencyException
            || error.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return Results.Conflict();
        }
        return operation switch
        {
            "delete" => Results.NoContent(),
            "publish" => Results.Created($"/api/control/schedules/{row.Id}", new { row.Id, row.Revision, row.Enabled }),
            "enable" or "disable" => Results.Ok(new { row.Id, row.Revision, row.Enabled, draft, published = Read(row.Published) }),
            _ => Results.Ok(new { row.Id, row.Revision, row.Enabled }),
        };
    }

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
        HashSet<string> Keys(Definition? definition) =>
            [.. definition?.Targets.Select(target => $"{target.PointId}:{target.Action}") ?? []];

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
                HashSet<string> changed = Keys(draft);
                changed.SymmetricExceptWith(Keys(input));
                Guid[] changedPoints = [.. changed.Select(key => Guid.Parse(key[..key.IndexOf(':', StringComparison.Ordinal)])).Distinct()];
                return await AllowAsync(all, RoleActions.ScheduleTime) && await AllowAsync(changedPoints, RoleActions.ScheduleTargets);
            case "publish" or "enable" or "disable":
                return await AllowAsync(all, RoleActions.SchedulePublish);
            case "delete":
                return await AllowAsync(all, RoleActions.ScheduleTargets);
            default:
                return false;
        }
    }

    internal static Definition? Read(string? value) => value is null ? null : JsonSerializer.Deserialize<Definition>(value, Json);

    private static bool Valid(Definition? input) => input is { Targets.Length: > 0 and <= 64, Holidays.Length: <= 366, Entries: null, FirstAt: { Year: >= 2000 and <= 9900 } }
        && input.Targets.All(item => item is not null
            && item.PointId != Guid.Empty && item.Action is { Length: > 0 and <= 48 }
            && item.Action.All(character => character is >= 'a' and <= 'z' or >= '0' and <= '9' or '-'))
        && input.Targets.Select(item => item.PointId).Distinct().Count() == input.Targets.Length;

    internal static async Task<Resolved[]?> ResolveAsync(ScadaDbContext database, IConfiguration configuration,
        Definition definition, CancellationToken token)
    {
        Guid[] ids = definition.Targets.Select(item => item.PointId).ToArray();
        Dictionary<Guid, Guid> devices = await database.Set<Point>()
            .Where(point => ids.Contains(point.Id) && point.Enabled && !point.IsCalculated)
            .ToDictionaryAsync(point => point.Id, point => point.DeviceId, token);
        Guid[] armingIds = [.. definition.Targets.Where(item => item.Action is ArmAction or DisarmAction).Select(item => item.PointId)];
        Dictionary<Guid, Guid> armable = await (
            from setting in database.Set<EquipmentPoint>()
            join alarm in database.Set<PointAlarm>() on setting.PointId equals alarm.PointId
            where armingIds.Contains(setting.PointId) && alarm.Enabled && alarm.ArmingSwitch
            select new { setting.PointId, setting.EquipmentId }).ToDictionaryAsync(item => item.PointId, item => item.EquipmentId, token);
        List<Resolved> resolved = [];
        foreach (Target target in definition.Targets)
        {
            if (target.Action is ArmAction or DisarmAction)
            {
                if (!armable.TryGetValue(target.PointId, out Guid equipmentId))
                {
                    return null;
                }

                resolved.Add(new Resolved(equipmentId, target.Action!, new EquipmentSchedule(target.PointId,
                    target.Action == ArmAction ? 1 : 0, definition.FirstAt!.Value, definition.Weekly ?? false, definition.Holidays!,
                    EquipmentControlKind.Arming)));
                continue;
            }

            IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{target.PointId}");
            if (!devices.TryGetValue(target.PointId, out Guid deviceId) || !settings.GetValue<bool>("Writable")
                || !double.TryParse(settings[$"ManualActions:{target.Action}"], System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture, out double value) || !double.IsFinite(value))
            {
                return null;
            }
            resolved.Add(new Resolved(deviceId, target.Action!,
                new EquipmentSchedule(target.PointId, value, definition.FirstAt!.Value, definition.Weekly ?? false, definition.Holidays!)));
        }
        return resolved.ToArray();
    }
}
