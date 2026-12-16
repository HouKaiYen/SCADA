using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Accounts.Roles;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.Schedules;

internal sealed class ScheduleService(ScadaDbContext database, IConfiguration configuration, TimeProvider clock)
{
    internal sealed record Target(Guid PointId, string Action);
    internal sealed record Definition(DateTimeOffset FirstAt, bool Weekly, DateOnly[] Holidays, Target[] Targets);
    internal sealed record Edit(int Revision, Definition? Definition);
    internal sealed record Resolved(Guid DeviceId, string Action, EquipmentSchedule Schedule);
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
        string? role = await database.Accounts.Where(account => account.Username == actor)
            .Select(account => account.Role).SingleOrDefaultAsync(token);
        if (role != AccountsModule.Administrator)
        {
            Target[] targets = definitions.SelectMany(definition => definition.Targets).Distinct().ToArray();
            Guid[] points = targets.Select(target => target.PointId).Distinct().ToArray();
            Dictionary<Guid, Guid> devices = await database.Set<Point>().Where(point => points.Contains(point.Id))
                .ToDictionaryAsync(point => point.Id, point => point.DeviceId, token);
            foreach (Target target in targets)
            {
                if (role is null || !devices.TryGetValue(target.PointId, out Guid deviceId))
                {
                    return Results.StatusCode(403);
                }
                string device = deviceId.ToString();
                string action = operation + "-" + target.Action;
                if (!await database.Set<RoleGrant>().AnyAsync(grant => grant.RoleId == role
                    && grant.ResourceType == "schedule" && grant.ResourceId == device && grant.Action == action, token))
                {
                    return Results.StatusCode(403);
                }
            }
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
        return operation == "delete" ? Results.NoContent() : Results.Ok(new { row.Id, row.Revision, row.Enabled });
    }

    internal static Definition? Read(string? value) => value is null ? null : JsonSerializer.Deserialize<Definition>(value, Json);

    private static bool Valid(Definition? input) => input is { Targets.Length: > 0 and <= 64, Holidays.Length: <= 366 }
        && input.FirstAt.Year is >= 2000 and <= 9900 && input.Targets.All(item => item is not null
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
        List<Resolved> resolved = [];
        foreach (Target target in definition.Targets)
        {
            IConfigurationSection settings = configuration.GetSection($"EquipmentControl:Points:{target.PointId}");
            if (!devices.TryGetValue(target.PointId, out Guid deviceId) || !settings.GetValue<bool>("Writable")
                || !double.TryParse(settings[$"ManualActions:{target.Action}"], System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture, out double value) || !double.IsFinite(value))
            {
                return null;
            }
            resolved.Add(new Resolved(deviceId, target.Action,
                new EquipmentSchedule(target.PointId, value, definition.FirstAt, definition.Weekly, definition.Holidays)));
        }
        return resolved.ToArray();
    }
}
