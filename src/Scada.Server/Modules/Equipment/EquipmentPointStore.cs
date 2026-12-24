using Microsoft.EntityFrameworkCore;
using Scada.Server.Modules.Reliability;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Alarms;
using Scada.Server.Modules.Points;

namespace Scada.Server.Modules.Equipment;

/// <summary>設備點位與通訊位址啟用狀態的共用資料操作；呼叫端負責交易。</summary>
internal sealed class EquipmentPointStore(ScadaDbContext database, TimeProvider clock)
{
    /// <summary>點位警報應有的一條規則；多狀態點位每個有等級的代碼一條，Code 為該代碼。</summary>
    internal sealed record DesiredAlarm(Guid PointId, long? Code, string Name, string Category, int Priority,
        string PagePath, string Condition, double ActiveValue, double? Threshold, bool HasArming);

    /// <summary>點位被刪除前移除它的警報來源；規則已有事件紀錄時保留規則並切斷與點位的關係，沒有事件時一併刪除。</summary>
    public async Task DetachAlarmsAsync(Guid[] pointIds, CancellationToken token)
    {
        Guid[] ruleIds = [.. await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null
            && pointIds.Contains(rule.OriginPointId.Value)).Select(rule => rule.Id).ToListAsync(token)];
        await database.Set<AlarmSource>().Where(source => pointIds.Contains(source.PointId) || ruleIds.Contains(source.RuleId))
            .ExecuteDeleteAsync(token);
        await RemoveRulesAsync(ruleIds, token);
    }

    /// <summary>
    /// 讓這些點位的警報規則與設定一致：新增或更新需要的規則與來源，不再需要的規則移除。
    /// 由點位警報產生的規則以來源點位與代碼辨識，群組與手動規則不受影響。
    /// </summary>
    public async Task SyncAlarmsAsync(Guid[] pointIds, IReadOnlyList<DesiredAlarm> desired, CancellationToken token)
    {
        List<AlarmRule> existing = await database.Set<AlarmRule>().Where(rule => rule.OriginPointId != null
            && pointIds.Contains(rule.OriginPointId.Value)).ToListAsync(token);
        Dictionary<(Guid, long?), AlarmRule> byKey = existing.ToDictionary(rule => (rule.OriginPointId!.Value, rule.OriginCode));
        List<AlarmSource> sources = [];
        foreach (DesiredAlarm alarm in desired)
        {
            Guid ruleId;
            AlarmRule rule;
            if (byKey.TryGetValue((alarm.PointId, alarm.Code), out AlarmRule? current))
            {
                ruleId = current.Id;
                rule = current with { Name = alarm.Name, Category = alarm.Category, Priority = alarm.Priority, PagePath = alarm.PagePath };
                database.Entry(current).CurrentValues.SetValues(rule);
                byKey.Remove((alarm.PointId, alarm.Code));
            }
            else
            {
                ruleId = Guid.NewGuid();
                database.Add(new AlarmRule(ruleId, alarm.Name, alarm.Category, alarm.Priority, alarm.PagePath, alarm.PointId, alarm.Code));
            }

            sources.Add(new AlarmSource(ruleId, alarm.PointId, alarm.ActiveValue, alarm.Condition, alarm.Threshold, alarm.HasArming));
        }

        // 只重建點位產生的規則的來源；點位在警報群組與手動規則中的來源保留
        Guid[] owned = [.. existing.Select(rule => rule.Id)];
        await database.Set<AlarmSource>().Where(source => owned.Contains(source.RuleId)).ExecuteDeleteAsync(token);
        await database.SaveChangesAsync(token);
        database.AddRange(sources);
        await database.SaveChangesAsync(token);
        await RemoveRulesAsync([.. byKey.Values.Select(rule => rule.Id)], token);
    }

    private async Task RemoveRulesAsync(Guid[] ruleIds, CancellationToken token)
    {
        if (ruleIds.Length == 0)
        {
            return;
        }

        await database.Set<AlarmSource>().Where(source => ruleIds.Contains(source.RuleId)).ExecuteDeleteAsync(token);
        Guid[] withEvents = [.. await database.Set<AlarmEvent>().Where(item => ruleIds.Contains(item.RuleId))
            .Select(item => item.RuleId).Distinct().ToListAsync(token)];
        await database.Set<AlarmRule>().Where(rule => ruleIds.Contains(rule.Id) && !withEvents.Contains(rule.Id))
            .ExecuteDeleteAsync(token);
        // 已有事件紀錄的規則留作歷史，不再與點位連動
        await database.Set<AlarmRule>().Where(rule => withEvents.Contains(rule.Id))
            .ExecuteUpdateAsync(update => update.SetProperty(rule => rule.OriginPointId, (Guid?)null)
                .SetProperty(rule => rule.OriginCode, (long?)null), token);
    }

    /// <summary>刪除設備點位（計算點位、解碼、歷史），並把不再被引用的位址改回不啟用。</summary>
    public async Task RemovePointsAsync(Guid[] pointIds, CancellationToken token)
    {
        if (pointIds.Length == 0)
        {
            return;
        }

        Guid[] sources = await SourcesOfAsync(pointIds, token);
        await DetachAlarmsAsync(pointIds, token);
        await ReliabilityBindingMaintenance.RemovePointsAsync(database, pointIds, ReliabilityService.Now(clock), token);
        await database.Set<PointSample>().Where(sample => pointIds.Contains(sample.PointId)).ExecuteDeleteAsync(token);
        await database.Set<Point>().Where(point => pointIds.Contains(point.Id) && point.IsCalculated)
            .ExecuteDeleteAsync(token);
        await ReleaseAddressesAsync(sources, token);
    }

    /// <summary>點位解碼引用的所有位址（數值來源、小數位與放大倍率來源）。</summary>
    public async Task<Guid[]> SourcesOfAsync(Guid[] pointIds, CancellationToken token) =>
        [.. await database.Set<PointDecodingConfiguration>().AsNoTracking()
            .Where(configuration => pointIds.Contains(configuration.PointId))
            .SelectMany(configuration => configuration.Sources.Select(source => source.SourcePointId))
            .Distinct().ToListAsync(token)];

    /// <summary>啟用被設備點位引用的位址。</summary>
    public Task EnableAddressesAsync(Guid[] addressIds, CancellationToken token) =>
        database.Set<Point>().Where(point => addressIds.Contains(point.Id) && !point.IsCalculated && !point.Enabled)
            .ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, true), token);

    /// <summary>候選位址中已沒有任何解碼引用者改回不啟用。</summary>
    public Task ReleaseAddressesAsync(Guid[] candidates, CancellationToken token)
    {
        IQueryable<PointDecodingConfiguration> configurations = database.Set<PointDecodingConfiguration>();
        return database.Set<Point>()
            .Where(point => candidates.Contains(point.Id) && !point.IsCalculated && point.Enabled
                && !configurations.Any(configuration =>
                    configuration.Sources.Any(source => source.SourcePointId == point.Id)))
            .ExecuteUpdateAsync(update => update.SetProperty(point => point.Enabled, false), token);
    }
}
