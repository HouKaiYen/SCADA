using Scada.Server.Modules.Energy.DemandShedding;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Equipment;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.EquipmentControl;

/// <summary>
/// 需量卸載用的設備啟停點：可寫入、非按鈕式、寫 1／0 代表啟動／停止的點位（與控制授權的判斷相同）。
/// 有指定時使用指定的點位；否則有多個時取以運轉狀態點位為實際值者，仍不唯一就視為沒有。
/// </summary>
internal sealed class EquipmentLoadSwitches(ScadaDbContext database) : ILoadSwitches
{
    public async Task<IReadOnlyList<LoadSwitch>> ReadAsync(IReadOnlyList<LoadChoice> loads, CancellationToken token)
    {
        Guid[] ids = [.. loads.Select(load => load.EquipmentId)];
        Dictionary<Guid, EquipmentItem> equipment = await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => ids.Contains(item.Id)).ToDictionaryAsync(item => item.Id, token);
        List<EquipmentPoint> writable = await database.Set<EquipmentPoint>().AsNoTracking()
            .Where(item => ids.Contains(item.EquipmentId) && item.Writable && !item.Pulse).ToListAsync(token);
        Guid[] pointIds = [.. writable.Select(item => item.PointId)];
        HashSet<Guid> coded = [.. await database.Set<PointState>().AsNoTracking()
            .Where(item => pointIds.Contains(item.PointId)).Select(item => item.PointId).ToListAsync(token)];
        HashSet<Guid> switches = [.. (await database.Set<PointDecodingConfiguration>().AsNoTracking()
                .Where(item => pointIds.Contains(item.PointId)).ToListAsync(token))
            .Where(item => !coded.Contains(item.PointId)
                && item.ReadRule().Mode is PointDecodingMode.Direct or PointDecodingMode.RegisterBit)
            .Select(item => item.PointId)];
        Dictionary<Guid, string> names = await database.Set<Point>().AsNoTracking()
            .Where(item => switches.Contains(item.Id)).ToDictionaryAsync(item => item.Id, item => item.Name, token);
        List<LoadSwitch> result = [];
        foreach ((Guid id, Guid? specified) in loads)
        {
            if (!equipment.TryGetValue(id, out EquipmentItem? owner))
            {
                continue;
            }

            EquipmentPoint[] available = [.. writable.Where(item => item.EquipmentId == id && switches.Contains(item.PointId))
                .OrderBy(item => item.DisplayOrder)];
            EquipmentPoint[] candidates = specified is not null ? [.. available.Where(item => item.PointId == specified)]
                : available.Length > 1
                    ? [.. available.Where(item => (item.FeedbackPointId ?? item.PointId) == owner.RunPointId)]
                    : available;
            EquipmentPoint? chosen = candidates.Length == 1 ? candidates[0] : null;
            bool? isOn = null;
            if (chosen is not null)
            {
                Guid feedback = chosen.FeedbackPointId ?? chosen.PointId;
                PointSample? latest = await database.Set<PointSample>().AsNoTracking()
                    .Where(sample => sample.PointId == feedback).OrderByDescending(sample => sample.SampledAt)
                    .FirstOrDefaultAsync(token);
                isOn = latest is { Quality: "good", Value: double value } ? value != 0 : null;
            }

            result.Add(new LoadSwitch(id, owner.Name, chosen?.PointId, isOn,
                [.. available.Select(item => new LoadSwitchPoint(item.PointId, names[item.PointId]))]));
        }

        return result;
    }

    public async Task<LoadStopHistory> SinceAsync(Guid pointId, DateTime since, CancellationToken token)
    {
        DateTimeOffset from = new(since, TimeSpan.Zero);
        List<EquipmentControlAudit> audits = await database.Set<EquipmentControlAudit>().AsNoTracking()
            .Where(item => item.PointId == pointId
                && (item.TargetKind == "control" || item.TargetKind == EquipmentControlService.ReleaseKind)
                && item.AcceptedAt >= from
                && item.Outcome != "rejected" && item.Outcome != "skipped")
            .OrderBy(item => item.AcceptedAt).ToListAsync(token);
        string shedding = EquipmentCommandSource.LoadShedding.ToString();
        int own = audits.FindIndex(item => item.Source == shedding);
        if (own < 0 || audits[own].Outcome != "written")
        {
            return new(false, null);
        }

        EquipmentControlAudit? later = audits.Skip(own + 1).LastOrDefault();
        return new(true, later is null ? null : later.SourceName ?? later.Actor);
    }
}
