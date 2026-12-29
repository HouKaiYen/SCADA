using Scada.Server.Modules.Points;
using Microsoft.EntityFrameworkCore;
using Scada.Server.Database;
using Scada.Server.Modules.Equipment;

namespace Scada.Server.Modules.Energy.DemandShedding;

/// <summary>需量卸載設定的填寫規則與啟停點檢查。</summary>
internal sealed class DemandSettingsValidator(ScadaDbContext database, ILoadSwitches switches)
{
    internal const int MaxStages = 3;
    private const int MaxDevices = 500;
    private const int MinDelaySec = 60;
    private const int MaxDelaySec = 86400;
    private const int MaxSampleIntervalSec = 30;
    private const int MaxText = 200;
    internal static readonly string[] DefaultStageLevels = [AlarmLevels.Notice, AlarmLevels.Normal, AlarmLevels.Critical];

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

            if (!AlarmLevels.All.Contains(stage.AlarmLevel))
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

    /// <summary>指定的啟停點須屬於該設備且可用；啟用時，使用中階段分不出啟停點的設備須先指定。</summary>
    public async Task CheckSwitchesAsync(DemandSettingsInput input, ValidationFailure failure, CancellationToken token)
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

    private async Task<bool> IsElectricSourceAsync(Guid id, CancellationToken token) =>
        await database.Set<VirtualMeter>().AnyAsync(item => item.Id == id, token)
        || (await MeterListReader.ReadAsync(database, token))
            .Any(item => item.EquipmentId == id && item.Kind == MeterCatalog.Electric);
}
