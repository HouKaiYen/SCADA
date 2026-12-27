using Scada.Server.Modules.Communication.Modbus;
using Scada.Server.Modules.Communication.Bacnet;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Points;
using static Scada.Server.Modules.Equipment.EquipmentPointPlanner;
using static Scada.Server.Modules.Equipment.PointSettings.EquipmentPointRules;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>檢查要發布的點位：填寫規則、通訊位址、重複使用、警報跳轉與照明功能。</summary>
internal sealed class EquipmentPointValidator(ScadaDbContext database, EquipmentContentReader contents,
    IPointBoardContents boards)
{
    public sealed record Plan(PointInput Point, Address Address, PointDecodingRule Rule);

    public sealed record Evaluation(List<Problem> Problems, List<Plan> Plans, List<PointInput> Existing);

    public async Task<Evaluation> EvaluateAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        PointInput[] points = input.Points!;
        List<Problem> problems = [];
        List<PointInput> existing = (await contents.ReadAsync(equipmentId, token)).Points;
        HashSet<Guid> existingIds = [.. existing.Select(point => point.Id!.Value)];
        HashSet<Guid> inputIds = [.. points.Where(point => point.Id is Guid id && id != Guid.Empty).Select(point => point.Id!.Value)];

        Guid[] referenced = [.. points.SelectMany(point => new[]
        {
            point.AddressId, point.Decode?.DecimalPlacesSourceId, point.Decode?.MultiplierSourceId
        }.Concat((point.Decode?.AdditionalAddressIds ?? []).Select(id => (Guid?)id))).OfType<Guid>().Distinct()];
        Dictionary<Guid, Address> addresses = await AddressesAsync(referenced, token);
        Guid[] taken = [.. await database.Set<Point>().AsNoTracking()
            .Where(point => inputIds.Contains(point.Id) && !existingIds.Contains(point.Id)).Select(point => point.Id)
            .ToListAsync(token)];

        List<Plan> plans = [];
        List<Address> following = [];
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
                    if (source is not Guid sourceId)
                    {
                        continue;
                    }
                    if (!addresses.TryGetValue(sourceId, out Address? scale))
                    {
                        own.Add(new Problem(id, "unknownSource", "decode"));
                    }
                    else if (BacnetObjects.ByArea(scale.Area) is not null)
                    {
                        own.Add(new Problem(id, "bacnetSource", "decode"));
                    }
                }
                await LoadFollowingAsync(following, address, point.Decode.Format, token);
                Resolution resolution = ResolveRule(address, point.Decode, point.States ?? [], Finder(addresses, following),
                    sourceId => addresses.GetValueOrDefault(sourceId));
                own.AddRange(resolution.Problems.Select(problem => problem with { PointId = id }));
                if (point.Writable && address.Area is string area && !CanWrite(area))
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
        problems.AddRange(await ValidateAlarmTargetsAsync(equipmentId, points, existing, token));
        problems.AddRange(await ValidateLightingAsync(equipmentId, input, token));
        List<Usage> others = await OtherUsagesAsync(equipmentId, [.. existingIds.Union(inputIds)],
            [.. plans.SelectMany(plan => plan.Rule.Sources)], token);
        problems.AddRange(FindConflicts([.. plans.Select(plan => new Planned(plan.Point.Id!.Value, plan.Point.Name!.Trim(),
            plan.Rule))], others));

        return new Evaluation(problems, plans, existing);
    }

    /// <summary>只檢查改過的跳轉目標：之前指定、現在不再出現的頁面照樣保留，不擋其他修改。</summary>
    private async Task<List<Problem>> ValidateAlarmTargetsAsync(Guid equipmentId, PointInput[] points,
        List<PointInput> existing, CancellationToken token)
    {
        Dictionary<Guid, AlarmTarget?> stored = existing.ToDictionary(point => point.Id!.Value, point => point.AlarmTarget);
        PointInput[] changed = [.. points.Where(point => point.Id is Guid id && point.AlarmTarget is not null
            && point.AlarmTarget != stored.GetValueOrDefault(id))];
        if (changed.Length == 0)
        {
            return [];
        }

        EquipmentItem item = await database.Set<EquipmentItem>().AsNoTracking()
            .SingleAsync(entry => entry.Id == equipmentId, token);
        Guid[] ids = [.. points.Select(point => point.Id).OfType<Guid>()];
        List<Problem> problems = [];
        foreach (PointInput point in changed)
        {
            if (!await AlarmTargetCheck.AllowsAsync(database, boards, item, ids, point.AlarmTarget!, token))
            {
                problems.Add(new Problem(point.Id, "invalidAlarmTarget", "alarmTarget"));
            }
        }

        return problems;
    }

    /// <summary>照明功能格：只有照明設備可設定；開關、調光與色溫須是該設備各自不同的可控制點位；方式、範圍與檔位須正確。</summary>
    private async Task<List<Problem>> ValidateLightingAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        List<Problem> problems = [];
        if (input.Lighting is not LightingInput lighting)
        {
            return problems;
        }

        string? subsystem = await database.Set<EquipmentItem>().AsNoTracking().Where(item => item.Id == equipmentId)
            .Select(item => item.SubsystemId).SingleOrDefaultAsync(token);
        if (subsystem != "lighting")
        {
            problems.Add(new Problem(null, "invalidLighting", "lighting"));
            return problems;
        }

        Dictionary<Guid, PointInput> byId = input.Points!.Where(point => point.Id is not null)
            .GroupBy(point => point.Id!.Value).ToDictionary(group => group.Key, group => group.First());
        bool Controllable(Guid? id) => id is Guid value && byId.TryGetValue(value, out PointInput? point) && point.Writable;
        if (lighting.SwitchPointId is not null && !Controllable(lighting.SwitchPointId))
        {
            problems.Add(new Problem(lighting.SwitchPointId, "invalidLighting", "lighting.switchPointId"));
        }
        problems.AddRange(ValidateDimmer(lighting, Controllable));
        problems.AddRange(ValidateColorTemp(lighting, Controllable));
        return problems;
    }

    private async Task<Dictionary<Guid, Address>> AddressesAsync(Guid[] ids, CancellationToken token)
    {
        IQueryable<ModbusPoint> modbus = database.Set<ModbusPoint>();
        IQueryable<BacnetPoint> bacnet = database.Set<BacnetPoint>();
        return await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id) && !point.IsCalculated)
            .Select(point => new
            {
                point.Id,
                point.DeviceId,
                Modbus = modbus.Where(item => item.PointId == point.Id).Select(item => new { item.Area, item.Address })
                    .FirstOrDefault(),
                Bacnet = bacnet.Where(item => item.PointId == point.Id)
                    .Select(item => new { item.ObjectType, item.ObjectInstance }).FirstOrDefault()
            })
            .ToDictionaryAsync(item => item.Id,
                item => new Address(item.Id, item.DeviceId,
                    item.Modbus?.Area ?? (item.Bacnet is { } bound ? BacnetObjects.ByType(bound.ObjectType)?.Area : null),
                    item.Modbus?.Address ?? item.Bacnet?.ObjectInstance), token);
    }

    /// <summary>規則解析是同步的，多暫存器格式要用到的後續位址先在這裡讀進來。</summary>
    private async Task LoadFollowingAsync(List<Address> following, Address start, string? format, CancellationToken token)
    {
        if (!Enum.TryParse(format, ignoreCase: true, out RegisterFormat parsed) || WordCount(parsed) == 1
            || start is not { Area: string area, Number: int number })
        {
            return;
        }

        int last = number + WordCount(parsed) - 1;
        following.AddRange(await (from point in database.Set<Point>().AsNoTracking()
                                  join modbus in database.Set<ModbusPoint>() on point.Id equals modbus.PointId
                                  where point.DeviceId == start.DeviceId && !point.IsCalculated && modbus.Area == area
                                      && modbus.Address > number && modbus.Address <= last
                                  orderby point.Id
                                  select new Address(point.Id, point.DeviceId, modbus.Area, modbus.Address)).ToListAsync(token));
    }

    private static AddressFinder Finder(Dictionary<Guid, Address> referenced, List<Address> following) => (deviceId, area, number) =>
        referenced.Values.Concat(following).FirstOrDefault(item =>
            item.DeviceId == deviceId && item.Area == area && item.Number == number);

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
}
