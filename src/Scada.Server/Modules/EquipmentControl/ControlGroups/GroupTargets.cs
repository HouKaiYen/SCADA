using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.EquipmentControl.Targets;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl.ControlGroups;

/// <summary>目前可控制的點位：所屬設備與點位名稱，以及顯示值換成寫入值的方式。</summary>
internal sealed record GroupTarget(string EquipmentName, string PointName, string? SubsystemId, ValueScale? Scale,
    Func<double, bool> Accepts)
{
    /// <summary>依目前設定要寫入的值；值不再符合設定時為 null。</summary>
    public double? ToRaw(double value) => GroupValues.ToRaw(value, Scale) is double raw && Accepts(raw) ? raw : null;
}

/// <summary>讀取群組成員可用的控制對象；可控制與否和控制入口、排程使用相同的設定。</summary>
internal static class GroupTargets
{
    public static async Task<Dictionary<Guid, GroupTarget>> ReadAsync(ScadaDbContext database, IConfiguration configuration,
        Guid[] ids, CancellationToken token)
    {
        Dictionary<Guid, Func<bool, double, bool>> equipment =
            await ControlTargetReader.EquipmentActionsAsync(database, ids, token);
        var points = await database.Set<Point>().AsNoTracking().Where(point => ids.Contains(point.Id))
            .Select(point => new { point.Id, point.Name, point.Enabled, point.IsCalculated }).ToListAsync(token);
        var cards = await (
            from setting in database.Set<EquipmentPoint>().AsNoTracking()
            join item in database.Set<EquipmentItem>().AsNoTracking() on setting.EquipmentId equals item.Id
            where ids.Contains(setting.PointId)
            select new { setting.PointId, setting.Pulse, item.Name, item.SubsystemId }).ToDictionaryAsync(row => row.PointId, token);
        Dictionary<Guid, ValueScale> scales = await ScalesAsync(database, ids, token);
        Dictionary<Guid, GroupTarget> targets = [];
        foreach (var point in points)
        {
            var card = cards.GetValueOrDefault(point.Id);
            Func<double, bool>? accepts =
                equipment.TryGetValue(point.Id, out Func<bool, double, bool>? control)
                    ? value => control(card?.Pulse ?? false, value)
                : point.Enabled && !point.IsCalculated && configuration.GetValue<bool>($"EquipmentControl:Points:{point.Id}:Writable")
                    ? _ => true
                : null;
            if (accepts is not null)
            {
                targets[point.Id] = new(card?.Name ?? "", point.Name, card?.SubsystemId, scales.GetValueOrDefault(point.Id), accepts);
            }
        }

        return targets;
    }

    /// <summary>調光與色溫點位目前的換算設定；其他點位不在結果中。</summary>
    public static async Task<Dictionary<Guid, ValueScale>> ScalesAsync(ScadaDbContext database, Guid[] ids,
        CancellationToken token)
    {
        List<EquipmentLighting> lighting = await database.Set<EquipmentLighting>().AsNoTracking()
            .Where(item => (item.DimmerPointId != null && ids.Contains(item.DimmerPointId.Value))
                || (item.ColorTempPointId != null && ids.Contains(item.ColorTempPointId.Value))).ToListAsync(token);
        Guid[] equipment = [.. lighting.Select(item => item.EquipmentId)];
        ILookup<Guid, ValueStep> dimmerSteps = (await database.Set<DimmerStep>().AsNoTracking()
            .Where(step => equipment.Contains(step.EquipmentId)).ToListAsync(token))
            .ToLookup(step => step.EquipmentId, step => new ValueStep(step.Value, step.Name));
        ILookup<Guid, ValueStep> colorSteps = (await database.Set<ColorTempStep>().AsNoTracking()
            .Where(step => equipment.Contains(step.EquipmentId)).ToListAsync(token))
            .ToLookup(step => step.EquipmentId, step => new ValueStep(step.Value, step.Name));
        Dictionary<Guid, ValueScale> scales = [];
        foreach (EquipmentLighting item in lighting)
        {
            if (item.DimmerPointId is Guid dimmer)
            {
                scales[dimmer] = new(item.DimmerMode == "stepless", item.DimmerMin ?? 0, item.DimmerMax ?? 0,
                    [.. dimmerSteps[item.EquipmentId]]);
            }

            if (item.ColorTempPointId is Guid color)
            {
                scales[color] = new(item.ColorTempMode == "stepless", item.ColorTempMin ?? 0, item.ColorTempMax ?? 0,
                    [.. colorSteps[item.EquipmentId]], item.ColorTempKelvinMin ?? 0, item.ColorTempKelvinMax ?? 0, "K");
            }
        }

        return scales;
    }
}
