using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Acquisition.Decoding;
using Scada.Server.Modules.Alarms.Detection;
using Scada.Server.Modules.Equipment.AlarmSettings;
using Scada.Server.Modules.Equipment.Placements;
using Scada.Server.Modules.Licensing;
using Scada.Server.Modules.Points;
using Scada.Server.Modules.Site;
using static Scada.Server.Modules.Equipment.PointSettings.EquipmentPointValidator;

namespace Scada.Server.Modules.Equipment.PointSettings;

/// <summary>設備點位的整批發布。</summary>
internal sealed class EquipmentPointService(ScadaDbContext database, EquipmentPointStore store,
    EquipmentPointValidator validator, EquipmentPointReader reader, EquipmentPlacementService placements,
    AlarmRuleRemoval removal, PointQuota quota)
{
    private const int MaxPoints = 500;
    private const int DisplayOrderShift = 1_000_000;

    public async Task<OperationResult> PublishAsync(Guid equipmentId, PublishInput input, CancellationToken token)
    {
        if (!IsWellFormed(input))
        {
            return OperationResult.Invalid;
        }

        await using IDbContextTransaction? transaction = await DatabaseWrites.BeginUnlessNestedAsync(database, token);
        // 整批匯入時由匯入服務在最後檢查一次額度
        int? used = transaction is null ? null : await quota.BeginAsync(token);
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

        Evaluation evaluation = await validator.EvaluateAsync(equipmentId, input, token);
        if (evaluation.Problems.Count > 0)
        {
            return OperationResult.Rejected(EquipmentPointProblems.ToFailure(evaluation.Problems, input.Points!));
        }

        await SaveAsync(item, input, evaluation, token);
        await placements.PruneAsync(item, token);
        await database.SaveChangesAsync(token);
        if (used is { } before && await quota.CheckAsync(before, token) is { } problem)
        {
            ValidationFailure failure = new();
            failure.Add("points", problem);
            return OperationResult.Rejected(failure);
        }
        if (transaction is not null)
        {
            await transaction.CommitAsync(token);
        }
        await removal.PublishAsync();
        database.ChangeTracker.Clear();
        return OperationResult.Completed(await reader.ViewAsync(item, token));
    }

    private static bool IsWellFormed(PublishInput input) =>
        input.Revision is not null && input.Points is { Length: <= MaxPoints } points && input.CardRows is not null
        && points.All(point => point is not null) && input.CardRows.All(row => row is not null);

    private async Task SaveAsync(EquipmentItem item, PublishInput input, Evaluation evaluation, CancellationToken token)
    {
        Guid equipmentId = item.Id;
        HashSet<Guid> inputIds = [.. evaluation.Plans.Select(plan => plan.Point.Id!.Value)];
        Guid[] ids = [.. inputIds];
        Guid[] existingIds = [.. evaluation.Existing.Select(point => point.Id!.Value)];
        Guid[] oldSources = await store.SourcesOfAsync(existingIds, token);
        await store.RemovePointsAsync([.. existingIds.Except(ids)], token);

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
            setting.AlarmTarget = point.AlarmTarget;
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

        string? pageName = await database.Set<SitePage>().AsNoTracking().Where(page => page.Id == item.PageId)
            .Select(page => page.Name).SingleOrDefaultAsync(token);
        await store.SyncAlarmsAsync(ids,
            PointAlarmRules.Desired(item, pageName,
                evaluation.Plans.Where(plan => plan.Point.Alarm is not null).Select(plan => SettingsOf(plan.Point))), token);

        await database.Set<EquipmentCardCell>().Where(cell => cell.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        database.AddRange(input.CardRows!.SelectMany((row, rowIndex) => row.Select((pointId, columnIndex) =>
            new EquipmentCardCell(equipmentId, rowIndex, columnIndex, pointId))));

        await database.Set<EquipmentLighting>().Where(row => row.EquipmentId == equipmentId).ExecuteDeleteAsync(token);
        if (input.Lighting is LightingInput lighting)
        {
            DimmerInput? dimmer = lighting.Dimmer;
            ColorTempInput? colorTemp = lighting.ColorTemp;
            bool steplessTemp = colorTemp?.Mode == "stepless";
            database.Add(new EquipmentLighting
            {
                EquipmentId = equipmentId,
                SwitchPointId = lighting.SwitchPointId,
                DimmerMode = dimmer?.Mode,
                DimmerPointId = dimmer?.PointId,
                DimmerMin = dimmer?.Mode == "stepless" ? dimmer.Min : null,
                DimmerMax = dimmer?.Mode == "stepless" ? dimmer.Max : null,
                ColorTempMode = colorTemp?.Mode,
                ColorTempPointId = colorTemp?.PointId,
                ColorTempMin = steplessTemp ? colorTemp!.Min : null,
                ColorTempMax = steplessTemp ? colorTemp!.Max : null,
                ColorTempKelvinMin = steplessTemp ? colorTemp!.KelvinMin : null,
                ColorTempKelvinMax = steplessTemp ? colorTemp!.KelvinMax : null
            });
            if (dimmer?.Mode == "steps")
            {
                database.AddRange(dimmer.Steps!.Select((step, index) =>
                    new DimmerStep(equipmentId, index, (step.Name ?? "").Trim(), step.Value!.Value)));
            }
            if (colorTemp?.Mode == "steps")
            {
                database.AddRange(colorTemp.Steps!.Select((step, index) =>
                    new ColorTempStep(equipmentId, index, (step.Name ?? "").Trim(), step.Value!.Value, step.Kelvin!.Value)));
            }
        }

        item.RunPointId = input.RunPointId;
        item.Revision++;
        await database.SaveChangesAsync(token);

        Guid[] wanted = [.. evaluation.Plans.SelectMany(plan => plan.Rule.SourceIds()).Distinct()];
        await store.EnableAddressesAsync(wanted, token);
        await store.ReleaseAddressesAsync([.. oldSources.Except(wanted)], token);
    }

    private static PointAlarmRules.Settings SettingsOf(PointInput point)
    {
        AlarmInput alarm = point.Alarm!;
        return new(point.Id!.Value, alarm.Enabled, alarm.Condition!, alarm.Threshold, alarm.Text!, alarm.Level ?? 0,
            alarm.ArmingSwitch, [.. (point.States ?? []).Select(state =>
                new PointAlarmRules.State(state.Code!.Value, state.Text!, state.Level))]);
    }
}
