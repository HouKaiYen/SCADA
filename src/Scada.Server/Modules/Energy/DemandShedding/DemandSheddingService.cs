using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;

namespace Scada.Server.Modules.Energy.DemandShedding;

internal sealed record DemandSwitchPoint(Guid EquipmentId, Guid PointId);

/// <summary>SwitchPoints 只列出工程人員指定啟停點的設備，其餘由系統判斷。</summary>
internal sealed record DemandStageSettings(Guid[]? DeviceIds, double? EstimatedKw, string? AlarmLevel, string? AlarmText,
    DemandSwitchPoint[]? SwitchPoints = null)
{
    public LoadChoice[] Loads() => [.. DeviceIds!.Select(id =>
        new LoadChoice(id, SwitchPoints?.FirstOrDefault(item => item.EquipmentId == id)?.PointId))];
}

/// <summary>只啟用或停用，不改其他設定。</summary>
internal sealed record DemandSwitchInput(int Revision, bool? Enabled);

/// <summary>Stages 可只送使用中的階段，或連同保留的第三階段一起送。</summary>
internal sealed record DemandSettingsInput(int Revision, bool? Enabled, int? StageCount, Guid? SourceId, double? ContractKw,
    double? ThresholdKw, int? DelaySec, double? RestoreBelowKw, int? RestoreDelaySec, DemandStageSettings[]? Stages,
    int? SampleIntervalSec = null);

internal sealed record DemandSettingsView(int Revision, bool Enabled, int StageCount, Guid? SourceId, double? ContractKw,
    double? ThresholdKw, int? DelaySec, double? RestoreBelowKw, int? RestoreDelaySec, DemandStageSettings[] Stages,
    int SampleIntervalSec, bool NeedsReview)
{
    /// <summary>計算用的共用門檻；尚未填齊時為 null。</summary>
    public DemandLimits? Limits() =>
        ThresholdKw is double threshold && DelaySec is int delay && RestoreBelowKw is double restore
            && RestoreDelaySec is int restoreDelay
            ? new DemandLimits(threshold, delay, restore, restoreDelay)
            : null;
}

internal sealed record DemandStageState(int Stage, DateTime? ShedAt);

internal sealed record DemandCommandView(Guid EquipmentId, string EquipmentName, string Result, string? Reason,
    string? Feedback);

internal sealed record DemandEventView(int Stage, string Direction, DateTime At, double? DemandKw,
    DemandCommandView[] Commands);

/// <summary>DemandKw 為 null 代表目前讀不到需量；Events 由新到舊。</summary>
internal sealed record DemandStateView(bool Enabled, double? DemandKw, DemandStageState[] Stages, DemandEventView[] Events);

internal sealed class DemandSheddingService(ScadaDbContext database, DemandSettingsReader reader,
    DemandSettingsValidator validator, DemandPowerReader meter)
{
    private const int RecentEvents = 20;

    /// <summary>只保存設定，不對設備下任何命令。</summary>
    public async Task<OperationResult> SaveAsync(DemandSettingsInput input, CancellationToken token)
    {
        ValidationFailure failure = await validator.CheckAsync(input, input.Enabled == true, token);
        if (input.Enabled is null)
        {
            failure.Add("enabled", "請指定是否啟用");
        }

        if (!failure.HasErrors)
        {
            await validator.CheckSwitchesAsync(input, failure, token);
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        DemandSheddingSettings? settings = await database.Set<DemandSheddingSettings>().SingleOrDefaultAsync(token);
        if ((settings?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        if (settings is null)
        {
            settings = new();
            database.Add(settings);
        }

        bool virtualSource = input.SourceId is Guid source
            && await database.Set<VirtualMeter>().AnyAsync(item => item.Id == source, token);
        settings.Revision = input.Revision + 1;
        settings.Enabled = input.Enabled!.Value;
        settings.StageCount = input.StageCount ?? DemandSettingsValidator.MaxStages;
        settings.SourceEquipmentId = virtualSource ? null : input.SourceId;
        settings.SourceVirtualMeterId = virtualSource ? input.SourceId : null;
        settings.ContractKw = input.ContractKw;
        settings.ThresholdKw = input.ThresholdKw;
        settings.DelaySec = input.DelaySec;
        settings.RestoreBelowKw = input.RestoreBelowKw;
        settings.RestoreDelaySec = input.RestoreDelaySec;
        settings.SampleIntervalSec = input.SampleIntervalSec ?? DemandSheddingSettings.DefaultSampleIntervalSec;
        settings.NeedsReview = false;

        await using IDbContextTransaction transaction = await database.Database.BeginTransactionAsync(token);
        await SaveStagesAsync(input.Stages!, token);
        if (!await DatabaseWrites.TrySaveAsync(database, token))
        {
            return OperationResult.Conflict;
        }

        await transaction.CommitAsync(token);
        return OperationResult.Completed(await reader.ReadAsync(token));
    }

    /// <summary>啟用時套用與儲存相同的檢查；由舊版遷移、尚未確認的設定不可直接啟用。</summary>
    public async Task<OperationResult> SwitchAsync(DemandSwitchInput input, CancellationToken token)
    {
        DemandSettingsView current = await reader.ReadAsync(token);
        if (current.Revision != input.Revision)
        {
            return OperationResult.Conflict;
        }

        ValidationFailure failure = new();
        if (input.Enabled is not bool enabled)
        {
            failure.Add("enabled", "請指定是否啟用");
            return OperationResult.Rejected(failure);
        }

        if (enabled)
        {
            DemandSettingsInput check = new(current.Revision, true, current.StageCount, current.SourceId, current.ContractKw,
                current.ThresholdKw, current.DelaySec, current.RestoreBelowKw, current.RestoreDelaySec, current.Stages,
                current.SampleIntervalSec);
            failure = await validator.CheckAsync(check, true, token);
            if (current.NeedsReview)
            {
                failure.Add("enabled", "設定由舊版帶入，請工程人員確認並儲存後再啟用");
            }

            if (!failure.HasErrors)
            {
                await validator.CheckSwitchesAsync(check, failure, token);
            }

            if (failure.HasErrors)
            {
                return OperationResult.Rejected(failure);
            }
        }

        DemandSheddingSettings? settings = await database.Set<DemandSheddingSettings>().SingleOrDefaultAsync(token);
        if (settings is null)
        {
            return OperationResult.Completed(current);
        }

        settings.Enabled = enabled;
        settings.Revision = input.Revision + 1;
        return await DatabaseWrites.TrySaveAsync(database, token)
            ? OperationResult.Completed(await reader.ReadAsync(token))
            : OperationResult.Conflict;
    }

    private async Task SaveStagesAsync(DemandStageSettings[] inputs, CancellationToken token)
    {
        Dictionary<int, DemandSheddingStage> existing = await database.Set<DemandSheddingStage>()
            .ToDictionaryAsync(item => item.Stage, token);
        // 送來的階段整批取代；沒送的階段保留，但移到其他階段的設備不再留在原處
        Guid[] assigned = [.. inputs.SelectMany(stage => stage.DeviceIds!)];
        await database.Set<DemandSheddingDevice>()
            .Where(item => item.Stage <= inputs.Length || assigned.Contains(item.EquipmentId)).ExecuteDeleteAsync(token);
        for (int number = 1; number <= inputs.Length; number++)
        {
            DemandStageSettings input = inputs[number - 1];
            if (!existing.TryGetValue(number, out DemandSheddingStage? stage))
            {
                stage = new() { Stage = number, AlarmLevel = input.AlarmLevel!, AlarmText = "" };
                database.Add(stage);
            }

            stage.EstimatedKw = input.EstimatedKw;
            stage.AlarmLevel = input.AlarmLevel!;
            stage.AlarmText = input.AlarmText?.Trim() ?? "";
            database.AddRange(input.Loads().Select((load, position) => new DemandSheddingDevice
            {
                EquipmentId = load.EquipmentId,
                Stage = number,
                Position = position,
                SwitchPointId = load.PointId
            }));
        }
    }

    public async Task<DemandStateView> ReadStateAsync(CancellationToken token)
    {
        DemandSettingsView view = await reader.ReadAsync(token);
        Dictionary<int, DateTime> shed = await (
            from active in database.Set<DemandSheddingActiveStage>()
            join occurrence in database.Set<DemandSheddingEvent>() on active.EventId equals occurrence.Id
            select new { active.Stage, occurrence.OccurredAt }).ToDictionaryAsync(item => item.Stage, item => item.OccurredAt, token);
        List<DemandSheddingEvent> events = await database.Set<DemandSheddingEvent>().AsNoTracking()
            .OrderByDescending(item => item.OccurredAt).Take(RecentEvents).ToListAsync(token);
        Guid[] ids = [.. events.Select(item => item.Id)];
        ILookup<Guid, DemandSheddingCommand> commands = (await database.Set<DemandSheddingCommand>().AsNoTracking()
                .Where(item => ids.Contains(item.EventId)).OrderBy(item => item.Position).ToListAsync(token))
            .ToLookup(item => item.EventId);
        return new DemandStateView(view.Enabled, await meter.ReadAsync(view.SourceId, token),
            [.. Enumerable.Range(1, view.StageCount).Union(shed.Keys).Order()
                .Select(stage => new DemandStageState(stage, shed.TryGetValue(stage, out DateTime at) ? at : null))],
            [.. events.Select(item => new DemandEventView(item.Stage, item.Direction, item.OccurredAt, item.DemandKw,
                [.. commands[item.Id].Select(command => new DemandCommandView(command.EquipmentId, command.EquipmentName,
                    command.Result, command.Reason, command.Feedback))]))]);
    }
}
