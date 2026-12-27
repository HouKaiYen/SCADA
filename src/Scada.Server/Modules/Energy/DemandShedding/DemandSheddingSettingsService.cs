using Scada.Server.Modules.Energy.Meters;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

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

internal sealed class DemandSheddingSettingsService(ScadaDbContext database, ILoadSwitches switches)
{
    private const int MaxStages = 3;
    private const int MaxDevices = 500;
    private const int MinDelaySec = 60;
    private const int MaxDelaySec = 86400;
    private const int MaxSampleIntervalSec = 30;
    private const int MaxText = 200;
    private static readonly string[] Levels = ["提示", "一般", "重大"];

    public async Task<DemandSettingsView> ReadAsync(CancellationToken token)
    {
        DemandSheddingSettings settings = await database.Set<DemandSheddingSettings>().AsNoTracking()
            .SingleOrDefaultAsync(token) ?? new();
        Dictionary<int, DemandSheddingStage> stages = await database.Set<DemandSheddingStage>().AsNoTracking()
            .ToDictionaryAsync(item => item.Stage, token);
        ILookup<int, DemandSheddingDevice> devices = (await database.Set<DemandSheddingDevice>().AsNoTracking()
                .OrderBy(item => item.Position).ToListAsync(token)).ToLookup(item => item.Stage);
        return new DemandSettingsView(settings.Revision, settings.Enabled, settings.StageCount,
            settings.SourceEquipmentId ?? settings.SourceVirtualMeterId, settings.ContractKw, settings.ThresholdKw,
            settings.DelaySec, settings.RestoreBelowKw, settings.RestoreDelaySec,
            [.. Enumerable.Range(1, MaxStages).Select(number => stages.TryGetValue(number, out DemandSheddingStage? stage)
                ? new DemandStageSettings([.. devices[number].Select(item => item.EquipmentId)], stage.EstimatedKw,
                    stage.AlarmLevel, stage.AlarmText, [.. devices[number].Where(item => item.SwitchPointId is not null)
                        .Select(item => new DemandSwitchPoint(item.EquipmentId, item.SwitchPointId!.Value))])
                : new DemandStageSettings([], null, Levels[number - 1], $"需量卸載：第 {number} 階段已卸載", []))],
            settings.SampleIntervalSec, settings.NeedsReview);
    }

    /// <summary>只保存設定，不對設備下任何命令。</summary>
    public async Task<OperationResult> SaveAsync(DemandSettingsInput input, CancellationToken token)
    {
        ValidationFailure failure = await CheckAsync(input, input.Enabled == true, token);
        if (input.Enabled is null)
        {
            failure.Add("enabled", "請指定是否啟用");
        }

        if (!failure.HasErrors)
        {
            await CheckSwitchesAsync(input, failure, token);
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
        settings.StageCount = input.StageCount ?? MaxStages;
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
        return OperationResult.Completed(await ReadAsync(token));
    }

    /// <summary>啟用時套用與儲存相同的檢查；由舊版遷移、尚未確認的設定不可直接啟用。</summary>
    public async Task<OperationResult> SwitchAsync(DemandSwitchInput input, CancellationToken token)
    {
        DemandSettingsView current = await ReadAsync(token);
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
            failure = await CheckAsync(check, true, token);
            if (current.NeedsReview)
            {
                failure.Add("enabled", "設定由舊版帶入，請工程人員確認並儲存後再啟用");
            }

            if (!failure.HasErrors)
            {
                await CheckSwitchesAsync(check, failure, token);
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
            ? OperationResult.Completed(await ReadAsync(token))
            : OperationResult.Conflict;
    }

    /// <summary>指定的啟停點須屬於該設備且可用；啟用時，使用中階段分不出啟停點的設備須先指定。</summary>
    private async Task CheckSwitchesAsync(DemandSettingsInput input, ValidationFailure failure, CancellationToken token)
    {
        DemandStageSettings[] stages = input.Stages!;
        Dictionary<Guid, LoadSwitch> found = (await switches.ReadAsync([.. stages.SelectMany(stage => stage.Loads())], token))
            .ToDictionary(item => item.EquipmentId);
        for (int index = 0; index < stages.Length; index++)
        {
            string path = $"stages[{index}].switchPoints";
            DemandSwitchPoint[] specified = stages[index].SwitchPoints ?? [];
            if (specified.DistinctBy(item => item.EquipmentId).Count() != specified.Length
                || specified.Any(item => !stages[index].DeviceIds!.Contains(item.EquipmentId)))
            {
                failure.Add(path, "指定啟停點的設備須在這個階段內，且只能指定一次");
                continue;
            }

            bool active = input.Enabled == true && index < (input.StageCount ?? MaxStages);
            foreach (LoadChoice load in stages[index].Loads())
            {
                LoadSwitch device = found[load.EquipmentId];
                if (device.PointId is not null)
                {
                    continue;
                }

                if (load.PointId is not null)
                {
                    failure.Add(path, $"「{device.Name}」指定的啟停點已不能使用，請重新選擇");
                }
                else if (active && device.Points.Length > 1)
                {
                    failure.Add(path, $"「{device.Name}」有多個可能的啟停點，請指定一個");
                }
            }
        }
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

    /// <summary>儲存與重播共用的檢查；enabled 為 false 時只檢查資料本身是否可保存。</summary>
    public async Task<ValidationFailure> CheckAsync(DemandSettingsInput input, bool enabled, CancellationToken token)
    {
        ValidationFailure failure = new();
        int count = input.StageCount ?? MaxStages;
        if (input.Revision < 0)
        {
            failure.Add("", "修訂號不正確");
        }

        if (input.SampleIntervalSec is < 1 or > MaxSampleIntervalSec)
        {
            failure.Add("sampleIntervalSec", $"需量取樣間隔須為 1 到 {MaxSampleIntervalSec} 秒");
        }

        if (count is not (2 or 3))
        {
            failure.Add("stageCount", "階段數只能是 2 或 3");
            return failure;
        }

        if (input.Stages is not { } stages || (stages.Length != count && stages.Length != MaxStages)
            || stages.Any(stage => stage?.DeviceIds is null || stage.DeviceIds.Length > MaxDevices))
        {
            failure.Add("stages", "各階段資料不完整");
            return failure;
        }

        Guid[] devices = [.. stages.SelectMany(stage => stage.DeviceIds!)];
        HashSet<Guid> known = [.. await database.Set<EquipmentItem>().AsNoTracking()
            .Where(item => devices.Contains(item.Id)).Select(item => item.Id).ToListAsync(token)];
        HashSet<Guid> used = [];
        for (int index = 0; index < stages.Length; index++)
        {
            DemandStageSettings stage = stages[index];
            string path = $"stages[{index}]";
            foreach (Guid id in stage.DeviceIds!)
            {
                if (!known.Contains(id))
                {
                    failure.Add(path + ".deviceIds", "設備已不存在，請移除或替換");
                }

                if (!used.Add(id))
                {
                    failure.Add(path + ".deviceIds", "同一設備只能屬於一個階段");
                }
            }

            if (!Levels.Contains(stage.AlarmLevel))
            {
                failure.Add(path + ".alarmLevel", "警報等級只能是提示、一般或重大");
            }

            if (stage.AlarmText?.Length > MaxText)
            {
                failure.Add(path + ".alarmText", $"警報文字不超過 {MaxText} 字");
            }

            if (!enabled || index >= count)
            {
                continue;
            }

            if (stage.DeviceIds.Length == 0)
            {
                failure.Add(path + ".deviceIds", "請至少加入一個設備");
            }

            if (stage.EstimatedKw is not >= 0)
            {
                failure.Add(path + ".estimatedKw", "請填預估卸載量，且不可為負");
            }

            if (string.IsNullOrWhiteSpace(stage.AlarmText))
            {
                failure.Add(path + ".alarmText", "請輸入警報文字");
            }
        }

        if (input.SourceId is Guid source && !await IsElectricSourceAsync(source, token))
        {
            failure.Add("sourceId", "需量來源必須是存在的電表或虛擬電表");
        }

        if (!enabled)
        {
            return failure;
        }

        if (input.SourceId is null)
        {
            failure.Add("sourceId", "請選擇需量來源電表");
        }

        if (input.ContractKw is not > 0)
        {
            failure.Add("contractKw", "契約容量須大於 0");
        }

        if (input.ThresholdKw is not > 0)
        {
            failure.Add("thresholdKw", "卸載門檻須大於 0");
        }
        else if (input.ThresholdKw > input.ContractKw)
        {
            failure.Add("thresholdKw", "卸載門檻不可超過契約容量");
        }

        if (input.RestoreBelowKw is not > 0 || !(input.RestoreBelowKw < input.ThresholdKw))
        {
            failure.Add("restoreBelowKw", "復歸值須大於 0 且低於卸載門檻");
        }

        if (input.DelaySec is not (>= MinDelaySec and <= MaxDelaySec))
        {
            failure.Add("delaySec", $"卸載延遲須為 {MinDelaySec} 到 {MaxDelaySec} 秒");
        }

        if (input.RestoreDelaySec is not (>= 0 and <= MaxDelaySec))
        {
            failure.Add("restoreDelaySec", "復歸延遲須為 0 到 86400 秒");
        }

        return failure;
    }

    private async Task<bool> IsElectricSourceAsync(Guid id, CancellationToken token) =>
        await database.Set<VirtualMeter>().AnyAsync(item => item.Id == id, token)
        || (await MeterDirectory.ReadAsync(database, token))
            .Any(item => item.EquipmentId == id && item.Kind == MeterCatalog.Electric);
}
