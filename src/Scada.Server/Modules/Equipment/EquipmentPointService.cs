using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Acquisition.Modbus;
using Scada.Server.Modules.Points;
using static Scada.Server.Modules.Equipment.EquipmentPointPlanner;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位的讀取、預覽與整批發布。</summary>
internal sealed class EquipmentPointService(ScadaDbContext database, EquipmentPointStore store)
{
    private const int MaxPoints = 500;
    private const int DisplayOrderShift = 1_000_000;
    private static readonly string[] Conditions = ["on", "off", "above", "below", "code"];
    private static readonly short[] Levels = [1, 3, 5];
    private static readonly string[] WritableAreas = ["coil", "holdingRegister"];

    internal sealed record Diff(Guid[] Added, Guid[] Removed, Guid[] Changed);
    internal sealed record AddressChanges(Guid[] Enabled, Guid[] Released);
    private sealed record Plan(PointInput Point, Address Address, PointDecodingRule Rule);
    private sealed record Evaluation(List<Problem> Problems, List<Plan> Plans, List<PointInput> Existing, Diff Diff,
        AddressChanges Addresses);

    public async Task<OperationResult> GetAsync(Guid equipmentId, CancellationToken token)
    {
        EquipmentItem? item = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.Id == equipmentId, token);
        return item is null ? OperationResult.Missing : OperationResult.Completed(await ViewAsync(item, token));
    }

    public async Task<OperationResult> PreviewAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }
        if (!await database.Set<EquipmentItem>().AnyAsync(entry => entry.Id == equipmentId, token))
        {
            return OperationResult.Missing;
        }

        Evaluation evaluation = await EvaluateAsync(equipmentId, input, token);
        return OperationResult.Completed(new { errors = evaluation.Problems, evaluation.Diff, evaluation.Addresses });
    }

    public async Task<OperationResult> PublishAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        EquipmentItem? item = await database.Set<EquipmentItem>()
            .FromSql($"SELECT * FROM scada_equipment WHERE id = {equipmentId} FOR UPDATE").SingleOrDefaultAsync(token);
        if (item is null)
        {
            return OperationResult.Missing;
        }
        if (input.Revision != item.Revision || item.Revision == int.MaxValue)
        {
            return OperationResult.Conflict;
        }

        Evaluation evaluation = await EvaluateAsync(equipmentId, input, token);
        if (evaluation.Problems.Count > 0)
        {
            return OperationResult.Rejected(new { errors = evaluation.Problems });
        }

        await SaveAsync(item, input, evaluation, token);
        await transaction.CommitAsync(token);
        database.ChangeTracker.Clear();
        return OperationResult.Completed(await ViewAsync(item, token));
    }

    private static bool IsWellFormed(PublishInput input) =>
        input.Revision is not null && input.Points is { Length: <= MaxPoints } points && input.CardRows is not null
        && points.All(point => point is not null) && input.CardRows.All(row => row is not null);

    private async Task<object> ViewAsync(EquipmentItem item, CancellationToken token)
    {
        int revision = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == item.Id)
            .Select(entry => entry.Revision).SingleAsync(token);
        Guid? runPointId = await database.Set<EquipmentItem>().AsNoTracking().Where(entry => entry.Id == item.Id)
            .Select(entry => entry.RunPointId).SingleAsync(token);
        List<EquipmentCardCell> cells = await database.Set<EquipmentCardCell>().AsNoTracking()
            .Where(cell => cell.EquipmentId == item.Id).ToListAsync(token);
        Guid[][] cardRows = [.. cells.GroupBy(cell => cell.RowIndex).OrderBy(row => row.Key)
            .Select(row => row.OrderBy(cell => cell.ColumnIndex).Select(cell => cell.PointId).ToArray())];
        return new
        {
            equipmentId = item.Id,
            revision,
            runPointId,
            cardRows,
            points = await ReadPointsAsync(item.Id, token)
        };
    }

    private async Task<List<PointInput>> ReadPointsAsync(Guid equipmentId, CancellationToken token)
    {
        List<EquipmentPoint> settings = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(point => point.EquipmentId == equipmentId).OrderBy(point => point.DisplayOrder).ToListAsync(token);
        Guid[] ids = [.. settings.Select(point => point.PointId)];
        Dictionary<Guid, string> names = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, point => point.Name, token);
        Dictionary<Guid, PointDecodingRule> rules = (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(configuration => ids.Contains(configuration.PointId)).ToListAsync(token))
            .ToDictionary(configuration => configuration.PointId, configuration => configuration.ReadRule());
        ILookup<Guid, PointState> states = (await database.Set<PointState>().AsNoTracking()
            .Where(state => ids.Contains(state.PointId)).OrderBy(state => state.Code).ToListAsync(token))
            .ToLookup(state => state.PointId);
        Dictionary<Guid, PointAlarm> alarms = await database.Set<PointAlarm>().AsNoTracking()
            .Where(alarm => ids.Contains(alarm.PointId)).ToDictionaryAsync(alarm => alarm.PointId, token);
        return [.. settings.Where(point => rules.ContainsKey(point.PointId)).Select(point => View(point,
            names.GetValueOrDefault(point.PointId, ""), rules[point.PointId], states[point.PointId],
            alarms.GetValueOrDefault(point.PointId)))];
    }

    private static PointInput View(EquipmentPoint point, string name, PointDecodingRule rule, IEnumerable<PointState> states,
        PointAlarm? alarm) => new(
        point.PointId, name, rule.Sources[0], DecodeOf(rule), point.Icon, point.OffText, point.OnText, point.Unit,
        point.Writable, point.Pulse, point.FeedbackPointId, point.FeedbackTimeoutMs, point.CodeRadix,
        point.HistoryPeriodSec is null && point.HistoryChangeBy is null ? null
            : new HistoryInput(point.HistoryPeriodSec, point.HistoryChangeBy),
        [.. states.Select(state => new StateInput(state.Code, state.Text, state.Level, state.Icon, state.IconState, state.IsOn))],
        alarm is null ? null
            : new AlarmInput(alarm.Enabled, alarm.Condition, alarm.Threshold, alarm.Text, alarm.Level, alarm.ArmingSwitch));

    private static DecodeInput DecodeOf(PointDecodingRule rule) => new(
        rule.Mode switch
        {
            PointDecodingMode.Direct => "direct",
            PointDecodingMode.RegisterBit => "registerBit",
            PointDecodingMode.Registers => "registers",
            PointDecodingMode.CodeMap => "codeMap",
            _ => rule.Mode.ToString()
        },
        rule.Bit, rule.Format?.ToString().ToLowerInvariant(), rule.LowWordFirst, rule.SwapBytes, rule.DecimalPlaces,
        rule.DecimalPlacesSource, rule.Multiplier, rule.MultiplierSource, rule.Invert);

    private static PointInput Normalize(PointInput point, PointDecodingRule rule) => point with
    {
        Name = point.Name!.Trim(),
        Decode = DecodeOf(rule),
        OffText = point.OffText ?? "",
        OnText = point.OnText ?? "",
        Unit = point.Unit ?? "",
        CodeRadix = point.CodeRadix ?? 10,
        History = point.History is { PeriodSec: null, ChangeBy: null } ? null : point.History,
        States = [.. (point.States ?? []).OrderBy(state => state.Code)],
        Alarm = point.Alarm
    };

    private async Task<Evaluation> EvaluateAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        PointInput[] points = input.Points!;
        List<Problem> problems = [];
        List<PointInput> existing = await ReadPointsAsync(equipmentId, token);
        HashSet<Guid> existingIds = [.. existing.Select(point => point.Id!.Value)];
        HashSet<Guid> inputIds = [.. points.Where(point => point.Id is Guid id && id != Guid.Empty).Select(point => point.Id!.Value)];

        Guid[] referenced = [.. points.SelectMany(point => new[]
        {
            point.AddressId, point.Decode?.DecimalPlacesSourceId, point.Decode?.MultiplierSourceId
        }).OfType<Guid>().Distinct()];
        Dictionary<Guid, Address> addresses = await AddressesAsync(referenced, token);
        Guid[] taken = [.. await database.Set<Point>().AsNoTracking()
            .Where(point => inputIds.Contains(point.Id) && !existingIds.Contains(point.Id)).Select(point => point.Id)
            .ToListAsync(token)];

        List<Plan> plans = [];
        HashSet<Guid> seen = [];
        foreach (PointInput point in points)
        {
            List<Problem> own = ValidateFields(point, seen, taken);
            if (point.Id is not Guid id || own.Any(problem => problem.Code == "invalidPoint"))
            {
                problems.AddRange(own);
                continue;
            }

            if (point.AddressId is not Guid addressId || !addresses.TryGetValue(addressId, out Address? address))
            {
                own.Add(new Problem(id, "unknownAddress", "addressId"));
            }
            else
            {
                foreach (Guid? source in new[] { point.Decode!.DecimalPlacesSourceId, point.Decode.MultiplierSourceId })
                {
                    if (source is Guid sourceId && !addresses.ContainsKey(sourceId))
                    {
                        own.Add(new Problem(id, "unknownSource", "decode"));
                    }
                }
                Resolution resolution = ResolveRule(address, point.Decode, point.States ?? [], Finder(addresses));
                own.AddRange(resolution.Problems.Select(problem => problem with { PointId = id }));
                if (point.Writable && address.Area is string area && !WritableAreas.Contains(area))
                {
                    own.Add(new Problem(id, "invalidControl", "writable"));
                }
                if (resolution.Rule is not null && own.Count == 0)
                {
                    plans.Add(new Plan(point, address, resolution.Rule));
                }
            }
            problems.AddRange(own);
        }

        problems.AddRange(ValidateLinks(input, inputIds));
        List<Usage> others = await OtherUsagesAsync(equipmentId, [.. existingIds.Union(inputIds)],
            [.. plans.SelectMany(plan => plan.Rule.Sources)], token);
        problems.AddRange(FindConflicts([.. plans.Select(plan => new Planned(plan.Point.Id!.Value, plan.Point.Name!.Trim(),
            plan.Rule))], others));

        Diff diff = DiffOf(existing, plans, inputIds);
        AddressChanges changes = await AddressChangesAsync(existingIds, plans, token);
        return new Evaluation(problems, plans, existing, diff, changes);
    }

    private static List<Problem> ValidateFields(PointInput point, HashSet<Guid> seen, Guid[] taken)
    {
        List<Problem> problems = [];
        Guid? id = point.Id;
        string name = point.Name?.Trim() ?? "";
        if (id is not Guid pointId || pointId == Guid.Empty || point.Decode is null || name.Length is 0 or > 160)
        {
            problems.Add(new Problem(id, "invalidPoint"));
            return problems;
        }
        if (!seen.Add(pointId))
        {
            problems.Add(new Problem(id, "invalidPoint", "id"));
            return problems;
        }
        if (taken.Contains(pointId))
        {
            problems.Add(new Problem(id, "pointTaken", "id"));
        }
        if (point.Icon is { Length: 0 or > 64 } || point.OffText is { Length: > 64 } || point.OnText is { Length: > 64 }
            || point.Unit is { Length: > 32 } || point.CodeRadix is not (null or 10 or 16)
            || point.History is { PeriodSec: <= 0 } or { ChangeBy: <= 0 })
        {
            problems.Add(new Problem(id, "invalidSettings"));
        }
        if (((point.Pulse || point.FeedbackPointId is not null || point.FeedbackTimeoutMs is not null) && !point.Writable)
            || point.FeedbackTimeoutMs is < 100 or > 60000)
        {
            problems.Add(new Problem(id, "invalidControl"));
        }

        StateInput[] states = point.States ?? [];
        if (states.Any(state => state is null || state.Code is null || state.Text?.Trim() is not { Length: > 0 and <= 64 }
                || state.Level is not null && !Levels.Contains(state.Level.Value)
                || state.Icon is { Length: 0 or > 64 } || state.IconState is { Length: 0 or > 32 })
            || states.Where(state => state?.Code is not null).GroupBy(state => state.Code).Any(group => group.Count() > 1)
            || states.Count(state => state?.IsOn == true) > 1
            || states.Length > 0 && point.Decode.Mode != "codeMap")
        {
            problems.Add(new Problem(id, "invalidState", "states"));
        }

        if (point.Alarm is AlarmInput alarm)
        {
            bool numeric = point.Decode.Mode == "registers";
            bool valid = alarm.Condition is string condition && Conditions.Contains(condition)
                && (condition is "above" or "below") == numeric && (condition == "code") == (point.Decode.Mode == "codeMap")
                && (alarm.Threshold is not null) == numeric
                && alarm.Text?.Trim() is { Length: > 0 and <= 160 } && alarm.Level is short level && Levels.Contains(level);
            if (!valid)
            {
                problems.Add(new Problem(id, "invalidAlarm", "alarm"));
            }
        }
        return problems;
    }

    private static List<Problem> ValidateLinks(PublishInput input, HashSet<Guid> inputIds)
    {
        List<Problem> problems = [];
        Dictionary<Guid, PointInput> byId = input.Points!.Where(point => point.Id is not null)
            .GroupBy(point => point.Id!.Value).ToDictionary(group => group.Key, group => group.First());
        foreach (PointInput point in input.Points!.Where(point => point.FeedbackPointId is not null))
        {
            if (point.FeedbackPointId == point.Id || !inputIds.Contains(point.FeedbackPointId!.Value))
            {
                problems.Add(new Problem(point.Id, "invalidFeedback", "feedbackPointId"));
            }
        }
        if (input.RunPointId is Guid run && (!byId.TryGetValue(run, out PointInput? runPoint) || runPoint.Writable))
        {
            problems.Add(new Problem(input.RunPointId, "invalidRunPoint", "runPointId"));
        }
        Guid[] cells = [.. input.CardRows!.SelectMany(row => row)];
        if (cells.Distinct().Count() != cells.Length || cells.Any(cell => !inputIds.Contains(cell)))
        {
            problems.Add(new Problem(null, "invalidCardRows", "cardRows"));
        }
        return problems;
    }

    private async Task<Dictionary<Guid, Address>> AddressesAsync(Guid[] ids, CancellationToken token)
    {
        IQueryable<ModbusPoint> modbus = database.Set<ModbusPoint>();
        return await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id) && !point.IsCalculated)
            .Select(point => new
            {
                point.Id,
                point.DeviceId,
                Modbus = modbus.Where(item => item.PointId == point.Id).Select(item => new { item.Area, item.Address })
                    .FirstOrDefault()
            })
            .ToDictionaryAsync(item => item.Id,
                item => new Address(item.Id, item.DeviceId, item.Modbus == null ? null : item.Modbus.Area,
                    item.Modbus == null ? null : item.Modbus.Address), token);
    }

    private AddressFinder Finder(Dictionary<Guid, Address> cache) => (deviceId, area, number) =>
    {
        Address? known = cache.Values.FirstOrDefault(item =>
            item.DeviceId == deviceId && item.Area == area && item.Number == number);
        if (known is not null)
        {
            return known;
        }

        Address? found = (from point in database.Set<Point>().AsNoTracking()
                          join modbus in database.Set<ModbusPoint>() on point.Id equals modbus.PointId
                          where point.DeviceId == deviceId && !point.IsCalculated && modbus.Area == area
                              && modbus.Address == number
                          orderby point.Id
                          select new Address(point.Id, point.DeviceId, modbus.Area, modbus.Address)).FirstOrDefault();
        if (found is not null)
        {
            cache[found.Id] = found;
        }
        return found;
    };

    private async Task<List<Usage>> OtherUsagesAsync(Guid equipmentId, Guid[] ownPointIds, Guid[] sources,
        CancellationToken token)
    {
        List<PointDecodingConfiguration> configurations = await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => !ownPointIds.Contains(configuration.PointId)
                && configuration.Sources.Any(source => source.Role == PointDecodingSource.Value
                    && sources.Contains(source.SourcePointId)))
            .ToListAsync(token);
        Guid[] ids = [.. configurations.Select(configuration => configuration.PointId)];
        var owners = await (from point in database.Set<Point>().AsNoTracking()
                            where ids.Contains(point.Id)
                            join setting in database.Set<EquipmentPoint>() on point.Id equals setting.PointId into settings
                            from setting in settings.DefaultIfEmpty()
                            join equipment in database.Set<EquipmentItem>() on setting.EquipmentId equals equipment.Id into items
                            from equipment in items.DefaultIfEmpty()
                            select new { point.Id, point.Name, EquipmentId = (Guid?)equipment.Id, EquipmentName = equipment.Name })
            .ToDictionaryAsync(item => item.Id, token);
        return [.. configurations.SelectMany(configuration =>
        {
            PointDecodingRule rule = configuration.ReadRule();
            var owner = owners[configuration.PointId];
            return Occupies(rule).Select(item => new Usage(item.Source, item.Bit, owner.Id, owner.Name, owner.EquipmentId,
                owner.EquipmentName));
        })];
    }

    private static Diff DiffOf(List<PointInput> existing, List<Plan> plans, HashSet<Guid> inputIds)
    {
        Dictionary<Guid, string> before = existing.ToDictionary(point => point.Id!.Value, Serialize);
        Guid[] added = [.. inputIds.Where(id => !before.ContainsKey(id))];
        Guid[] removed = [.. before.Keys.Where(id => !inputIds.Contains(id))];
        Guid[] changed = [.. plans.Where(plan => before.TryGetValue(plan.Point.Id!.Value, out string? old)
            && old != Serialize(Normalize(plan.Point, plan.Rule))).Select(plan => plan.Point.Id!.Value)];
        return new Diff(added, removed, changed);
    }

    private static string Serialize(PointInput point) => JsonSerializer.Serialize(point with
    {
        States = [.. (point.States ?? []).OrderBy(state => state.Code)]
    });

    private async Task<AddressChanges> AddressChangesAsync(HashSet<Guid> existingIds, List<Plan> plans,
        CancellationToken token)
    {
        Guid[] wanted = [.. plans.SelectMany(plan => plan.Rule.SourceIds()).Distinct()];
        Guid[] old = await store.SourcesOfAsync([.. existingIds], token);
        Guid[] enabled = [.. await database.Set<Point>().AsNoTracking()
            .Where(point => wanted.Contains(point.Id) && !point.Enabled).Select(point => point.Id).ToListAsync(token)];
        Guid[] candidates = [.. old.Except(wanted)];
        Guid[] own = [.. existingIds];
        Guid[] stillUsed = [.. await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => !own.Contains(configuration.PointId))
            .SelectMany(configuration => configuration.Sources.Select(source => source.SourcePointId))
            .Where(source => candidates.Contains(source)).Distinct().ToListAsync(token)];
        return new AddressChanges(enabled, [.. candidates.Except(stillUsed)]);
    }

    private async Task SaveAsync(EquipmentItem item, PublishInput input, Evaluation evaluation, CancellationToken token)
    {
        Guid equipmentId = item.Id;
        HashSet<Guid> inputIds = [.. evaluation.Plans.Select(plan => plan.Point.Id!.Value)];
        Guid[] ids = [.. inputIds];
        Guid[] oldSources = await store.SourcesOfAsync([.. evaluation.Existing.Select(point => point.Id!.Value)], token);
        await store.RemovePointsAsync([.. evaluation.Diff.Removed], token);

        // 先移開顯示順序並清除實際值，避免重新排序與互相引用時暫時違反唯一索引或外鍵。
        await database.Set<EquipmentPoint>().Where(point => point.EquipmentId == equipmentId).ExecuteUpdateAsync(update => update
            .SetProperty(point => point.DisplayOrder, point => point.DisplayOrder + DisplayOrderShift)
            .SetProperty(point => point.FeedbackPointId, (Guid?)null), token);

        Dictionary<Guid, Point> stored = await database.Set<Point>().Where(point => ids.Contains(point.Id))
            .ToDictionaryAsync(point => point.Id, token);
        foreach (Plan plan in evaluation.Plans)
        {
            Point desired = new(plan.Point.Id!.Value, plan.Address.DeviceId, plan.Point.Name!.Trim(), true, true);
            if (stored.TryGetValue(desired.Id, out Point? row))
            {
                database.Entry(row).CurrentValues.SetValues(desired);
            }
            else
            {
                database.Add(desired);
            }
        }
        await database.SaveChangesAsync(token);

        Dictionary<Guid, int> revisions = await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => ids.Contains(configuration.PointId))
            .ToDictionaryAsync(configuration => configuration.PointId, configuration => configuration.Revision, token);
        await database.Set<PointDecodingConfiguration>().Where(configuration => ids.Contains(configuration.PointId))
            .ExecuteDeleteAsync(token);
        foreach (Plan plan in evaluation.Plans)
        {
            Guid id = plan.Point.Id!.Value;
            PointDecodingConfiguration configuration = new()
            {
                PointId = id,
                Revision = revisions.GetValueOrDefault(id) + 1,
                Definition = "{}"
            };
            configuration.WriteRule(plan.Rule);
            database.Add(configuration);
        }

        Dictionary<Guid, EquipmentPoint> settings = await database.Set<EquipmentPoint>()
            .Where(point => point.EquipmentId == equipmentId).ToDictionaryAsync(point => point.PointId, token);
        for (int index = 0; index < evaluation.Plans.Count; index++)
        {
            PointInput point = evaluation.Plans[index].Point;
            if (!settings.TryGetValue(point.Id!.Value, out EquipmentPoint? setting))
            {
                setting = new EquipmentPoint { PointId = point.Id.Value, EquipmentId = equipmentId };
                settings[setting.PointId] = setting;
                database.Add(setting);
            }
            setting.DisplayOrder = index;
            setting.Icon = point.Icon;
            setting.OffText = point.OffText ?? "";
            setting.OnText = point.OnText ?? "";
            setting.Unit = point.Unit ?? "";
            setting.Writable = point.Writable;
            setting.Pulse = point.Pulse;
            setting.FeedbackTimeoutMs = point.FeedbackTimeoutMs;
            setting.CodeRadix = point.CodeRadix ?? 10;
            setting.HistoryPeriodSec = point.History?.PeriodSec;
            setting.HistoryChangeBy = point.History?.ChangeBy;
        }
        await database.SaveChangesAsync(token);
        foreach (Plan plan in evaluation.Plans)
        {
            settings[plan.Point.Id!.Value].FeedbackPointId = plan.Point.FeedbackPointId;
        }

        await database.Set<PointState>().Where(state => ids.Contains(state.PointId)).ExecuteDeleteAsync(token);
        database.AddRange(evaluation.Plans.SelectMany(plan => (plan.Point.States ?? []).Select(state => new PointState(
            plan.Point.Id!.Value, state.Code!.Value, state.Text!.Trim(), state.Level, state.Icon, state.IconState, state.IsOn))));

        Dictionary<Guid, PointAlarm> alarms = await database.Set<PointAlarm>().Where(alarm => ids.Contains(alarm.PointId))
            .ToDictionaryAsync(alarm => alarm.PointId, token);
        foreach (Plan plan in evaluation.Plans)
        {
            Guid id = plan.Point.Id!.Value;
            AlarmInput? alarm = plan.Point.Alarm;
            alarms.TryGetValue(id, out PointAlarm? row);
            if (alarm is null)
            {
                if (row is not null)
                {
                    database.Remove(row);
                }
                continue;
            }

            PointAlarm desired = new(id, alarm.Enabled, alarm.Condition!, alarm.Threshold, alarm.Text!.Trim(),
                alarm.Level!.Value, alarm.ArmingSwitch);
            if (row is null)
            {
                database.Add(desired);
            }
            else
            {
                database.Entry(row).CurrentValues.SetValues(desired);
            }
        }

        await database.Set<EquipmentCardCell>().Where(cell => cell.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        database.AddRange(input.CardRows!.SelectMany((row, rowIndex) => row.Select((pointId, columnIndex) =>
            new EquipmentCardCell(equipmentId, rowIndex, columnIndex, pointId))));

        item.RunPointId = input.RunPointId;
        item.Revision++;
        await database.SaveChangesAsync(token);

        Guid[] wanted = [.. evaluation.Plans.SelectMany(plan => plan.Rule.SourceIds()).Distinct()];
        await store.EnableAddressesAsync(wanted, token);
        await store.ReleaseAddressesAsync([.. oldSources.Except(wanted)], token);
    }
}
